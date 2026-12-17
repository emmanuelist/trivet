#![no_std]
//! ReplayFeed: a disclosed stand-in price feed, used only on Stellar testnet.
//!
//! By default it passes every price from a live Reflector feed through unchanged. When anyone
//! calls [`ReplayFeed::play`], it replays a recorded sequence of oracle rounds on one asset: the
//! live price is multiplied by each recorded round's ratio to the first, one round per `step`
//! seconds, and the last ratio is held for `hold` seconds before the feed returns to passthrough.
//!
//! The recorded rounds are the four Reflector returned for USTRY in the 22 Feb 2026 mainnet
//! borrow (ledger 61,340,384; docs/EVIDENCE.md E-016): two normal, then two about 100.94 times
//! higher. On testnet the ratio is applied to the collateral asset of our pools, so a lending
//! pool can be shown the same jump.
//!
//! It answers in two forms: `Other(Symbol)`, as Trivet calls the Reflector slot, and
//! `Stellar(token)`, as a Blend pool calls its oracle. Configuration is set at deployment;
//! there is no admin.

use soroban_sdk::{
    contract, contractclient, contracterror, contractevent, contractimpl, contracttype,
    panic_with_error, Address, Env, Symbol, Vec,
};

/// Same scale as Reflector, whose prices pass through unconverted.
pub const DECIMALS: u32 = 14;

const TTL_THRESHOLD: u32 = 17_280 * 30;
const TTL_EXTEND_TO: u32 = 17_280 * 120;

/// SEP-40 asset identifier, with the same XDR shape as Trivet's and Reflector's.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Asset {
    Stellar(Address),
    Other(Symbol),
}

/// SEP-40 price record: `price` at [`DECIMALS`] decimals, `timestamp` in seconds.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PriceData {
    pub price: i128,
    pub timestamp: u64,
}

/// A token contract and the symbol the source feed knows it by.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Listing {
    pub token: Address,
    pub code: Symbol,
}

/// The frozen configuration.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Config {
    /// The live feed passed through (Reflector, SEP-40).
    pub source: Address,
    pub listings: Vec<Listing>,
    /// The asset the recorded rounds are replayed on.
    pub target: Symbol,
    /// Recorded rounds, oldest first, at the source's decimals. Only their ratios are used.
    pub rounds: Vec<i128>,
    /// Seconds between rounds in the replay.
    pub step: u64,
    /// Seconds the last round is held before the feed returns to passthrough.
    pub hold: u64,
}

/// Where a replay stands.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Replay {
    /// Ledger time the current or last replay started; `None` if none has been played.
    pub started: Option<u64>,
    /// Ledger time the current or last replay ends.
    pub ends: Option<u64>,
    /// Index of the round being replayed now; `None` when passing through.
    pub round: Option<u32>,
}

#[contracttype]
enum Key {
    Config,
    Started,
}

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    BadRounds = 1,
    BadTiming = 2,
    UnknownTarget = 3,
    AlreadyPlaying = 4,
}

/// Published when a replay starts: what it replays, on what, and when it ends.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ReplayStarted {
    #[topic]
    pub target: Symbol,
    pub started: u64,
    pub ends: u64,
    pub rounds: Vec<i128>,
    pub step: u64,
}

/// The live source, as Reflector exposes it.
#[contractclient(name = "SourceClient")]
pub trait SourceInterface {
    fn lastprice(env: Env, asset: Asset) -> Option<PriceData>;
}

#[contract]
pub struct ReplayFeed;

fn config(env: &Env) -> Config {
    env.storage().instance().get(&Key::Config).unwrap()
}

/// Length of a full replay: every round after the first gets one step, then the hold.
fn duration(c: &Config) -> u64 {
    c.step * (c.rounds.len() as u64 - 1) + c.hold
}

/// The round being replayed at `now`, or `None` when passing through.
fn current_round(env: &Env, c: &Config, now: u64) -> Option<u32> {
    let started: u64 = env.storage().instance().get(&Key::Started)?;
    let elapsed = now.checked_sub(started)?;
    if elapsed >= duration(c) {
        return None;
    }
    let last = c.rounds.len() - 1;
    Some(((elapsed / c.step) as u32).min(last))
}

#[contractimpl]
impl ReplayFeed {
    pub fn __constructor(
        env: Env,
        source: Address,
        listings: Vec<Listing>,
        target: Symbol,
        rounds: Vec<i128>,
        step: u64,
        hold: u64,
    ) {
        if rounds.len() < 2 || rounds.iter().any(|r| r <= 0) {
            panic_with_error!(&env, Error::BadRounds);
        }
        if step == 0 || hold == 0 || step > 3_600 || hold > 86_400 {
            panic_with_error!(&env, Error::BadTiming);
        }
        if !listings.iter().any(|l| l.code == target) {
            panic_with_error!(&env, Error::UnknownTarget);
        }
        let c = Config {
            source,
            listings,
            target,
            rounds,
            step,
            hold,
        };
        env.storage().instance().set(&Key::Config, &c);
        env.storage()
            .instance()
            .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    pub fn decimals() -> u32 {
        DECIMALS
    }

    /// The source's price for `asset`, scaled by the recorded round's ratio while a replay runs
    /// on that asset. `None` for an unlisted token, or if the source returns nothing usable.
    pub fn lastprice(env: Env, asset: Asset) -> Option<PriceData> {
        let c = config(&env);
        let code = match asset {
            Asset::Other(code) => code,
            Asset::Stellar(token) => c.listings.iter().find(|l| l.token == token)?.code,
        };
        let live =
            match SourceClient::new(&env, &c.source).try_lastprice(&Asset::Other(code.clone())) {
                Ok(Ok(Some(p))) if p.price > 0 => p,
                _ => return None,
            };
        if code != c.target {
            return Some(live);
        }
        match current_round(&env, &c, env.ledger().timestamp()) {
            None => Some(live),
            Some(i) => {
                let first = c.rounds.get_unchecked(0);
                let round = c.rounds.get_unchecked(i);
                // Multiply before dividing so no precision is lost; an overflow gives no price.
                let price = live.price.checked_mul(round)? / first;
                Some(PriceData {
                    price,
                    timestamp: live.timestamp,
                })
            }
        }
    }

    /// Starts a replay now. Anyone may call it; it fails while a replay is running.
    pub fn play(env: Env) -> Replay {
        let c = config(&env);
        let now = env.ledger().timestamp();
        if current_round(&env, &c, now).is_some() {
            panic_with_error!(&env, Error::AlreadyPlaying);
        }
        env.storage().instance().set(&Key::Started, &now);
        env.storage()
            .instance()
            .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
        let ends = now + duration(&c);
        ReplayStarted {
            target: c.target.clone(),
            started: now,
            ends,
            rounds: c.rounds.clone(),
            step: c.step,
        }
        .publish(&env);
        Replay {
            started: Some(now),
            ends: Some(ends),
            round: Some(0),
        }
    }

    /// Where the replay stands now.
    pub fn replay(env: Env) -> Replay {
        let c = config(&env);
        let started: Option<u64> = env.storage().instance().get(&Key::Started);
        Replay {
            started,
            ends: started.map(|s| s + duration(&c)),
            round: current_round(&env, &c, env.ledger().timestamp()),
        }
    }

    pub fn config(env: Env) -> Config {
        config(&env)
    }
}

#[cfg(test)]
mod test;
