#![no_std]
//! Trivet: a SEP-40 price oracle for Stellar lending pools that returns a price only when
//! two of three separately operated oracle networks (Reflector, RedStone, Chainlink) are
//! fresh and agree, and returns no price otherwise.
//!
//! Configuration (sources, feeds, freshness windows, tolerances) is set once at deployment.
//! There is no admin, no setter and no upgrade path.

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, Address,
    BytesN, Env, String, Symbol, Vec,
};

pub mod aggregate;
pub mod normalize;
pub mod sources;

use aggregate::{decide, Leg, Verdict};

/// Decimal places of every price Trivet returns. Matches Reflector's scale, so its readings
/// need no conversion; RedStone and Chainlink readings are converted in [`normalize`].
pub const DECIMALS: u32 = 14;

/// Tolerances above 10% are refused at deployment: past that, "agree" stops meaning anything.
pub const MAX_TOLERANCE_BPS: u32 = 1_000;
/// Blend rejects prices older than 24 hours, so no window may be longer.
pub const MAX_WINDOW_SECONDS: u64 = 86_400;

/// Instance storage is extended by [`Trivet::record`], which a recorder calls regularly.
const TTL_THRESHOLD: u32 = 17_280 * 30; // about 30 days of 5-second ledgers
const TTL_EXTEND_TO: u32 = 17_280 * 120; // about 120 days

/// SEP-40 asset identifier. Defined here with the same XDR shape as the `sep-40-oracle`
/// crate, which does not support soroban-sdk 30.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Asset {
    Stellar(Address),
    Other(Symbol),
}

/// SEP-40 price record: `price` at [`DECIMALS`] decimal places, `timestamp` in seconds.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PriceData {
    pub price: i128,
    pub timestamp: u64,
}

/// The three oracle networks' contract addresses.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Sources {
    pub reflector: Address,
    pub redstone: Address,
    pub chainlink: Address,
}

/// Seconds a reading from each network stays fresh, for one asset.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Windows {
    pub reflector: u64,
    pub redstone: u64,
    pub chainlink: u64,
}

/// One priced asset: how a pool names it, how each network names it, and its rules.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Feed {
    /// The asset as a pool asks for it, usually `Asset::Stellar(token_address)`.
    pub asset: Asset,
    /// Reflector's identifier, e.g. `Asset::Other("XLM")`.
    pub reflector: Asset,
    /// RedStone feed id, e.g. "XLM".
    pub redstone: String,
    /// Chainlink data id, zero-padded to 32 bytes.
    pub chainlink: BytesN<32>,
    pub windows: Windows,
    /// Allowed distance from the median, in basis points (50 = ±0.5%).
    pub tolerance_bps: u32,
}

/// A decision with the three readings behind it: what [`Trivet::record`] returns.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Outcome {
    pub verdict: Verdict,
    /// 14 decimals; 0 when refused.
    pub price: i128,
    /// The oldest agreeing reading; 0 when refused.
    pub timestamp: u64,
    /// Ledger time of the decision.
    pub read_at: u64,
    pub reflector: Leg,
    pub redstone: Leg,
    pub chainlink: Leg,
}

/// Emitted for every price and every refusal, with the three readings, so the full record
/// can be rebuilt from the chain.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Level {
    #[topic]
    pub asset: Asset,
    #[topic]
    pub verdict: Verdict,
    pub price: i128,
    pub timestamp: u64,
    pub read_at: u64,
    pub reflector: Leg,
    pub redstone: Leg,
    pub chainlink: Leg,
}

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    /// No feeds were given at deployment.
    NoFeeds = 1,
    /// The same asset was configured twice.
    DuplicateAsset = 2,
    /// A tolerance of 0 or above [`MAX_TOLERANCE_BPS`].
    BadTolerance = 3,
    /// A freshness window of 0 or above [`MAX_WINDOW_SECONDS`].
    BadWindow = 4,
    /// [`Trivet::record`] was asked about an asset Trivet does not price.
    UnknownAsset = 5,
}

#[contracttype]
#[derive(Clone)]
enum Key {
    Sources,
    Feeds,
    Feed(Asset),
}

#[contract]
pub struct Trivet;

#[contractimpl]
impl Trivet {
    /// Sets the sources and feeds, once. They cannot be changed afterwards.
    pub fn __constructor(env: Env, sources: Sources, feeds: Vec<Feed>) {
        if feeds.is_empty() {
            panic_with_error!(&env, Error::NoFeeds);
        }
        let store = env.storage().instance();
        let mut assets = Vec::new(&env);
        for feed in feeds.iter() {
            if feed.tolerance_bps == 0 || feed.tolerance_bps > MAX_TOLERANCE_BPS {
                panic_with_error!(&env, Error::BadTolerance);
            }
            let w = &feed.windows;
            for s in [w.reflector, w.redstone, w.chainlink] {
                if s == 0 || s > MAX_WINDOW_SECONDS {
                    panic_with_error!(&env, Error::BadWindow);
                }
            }
            if store.has(&Key::Feed(feed.asset.clone())) {
                panic_with_error!(&env, Error::DuplicateAsset);
            }
            store.set(&Key::Feed(feed.asset.clone()), &feed);
            assets.push_back(feed.asset.clone());
        }
        store.set(&Key::Sources, &sources);
        store.set(&Key::Feeds, &assets);
        store.extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    /// SEP-40: the number of decimal places in every returned price.
    pub fn decimals(_env: Env) -> u32 {
        DECIMALS
    }

    /// SEP-40, as Blend calls it. Returns a price only when at least two of the three networks
    /// are fresh and agree; otherwise `None`, which makes a Blend pool revert the action.
    /// Emits a [`Level`] event either way (on a reverted transaction it is rolled back with
    /// it; [`Trivet::record`] keeps refusals on chain).
    pub fn lastprice(env: Env, asset: Asset) -> Option<PriceData> {
        let feed: Feed = env.storage().instance().get(&Key::Feed(asset.clone()))?;
        let outcome = Self::evaluate(&env, &feed);
        publish(&env, &asset, &outcome);
        (outcome.verdict == Verdict::Agreed).then_some(PriceData {
            price: outcome.price,
            timestamp: outcome.timestamp,
        })
    }

    /// Takes the same decision as `lastprice` without failing, emits it, and returns it with
    /// the three readings. Anyone can call it; a recorder calls it on a schedule so refusals
    /// stay on chain even when the borrow they stopped was reverted.
    pub fn record(env: Env, asset: Asset) -> Outcome {
        let store = env.storage().instance();
        let feed: Feed = store
            .get(&Key::Feed(asset.clone()))
            .unwrap_or_else(|| panic_with_error!(&env, Error::UnknownAsset));
        store.extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
        let outcome = Self::evaluate(&env, &feed);
        publish(&env, &asset, &outcome);
        outcome
    }

    /// The three networks' addresses, as set at deployment.
    pub fn sources(env: Env) -> Sources {
        env.storage().instance().get(&Key::Sources).unwrap()
    }

    /// Every priced asset with its identifiers, windows and tolerance, as set at deployment.
    pub fn feeds(env: Env) -> Vec<Feed> {
        let store = env.storage().instance();
        let assets: Vec<Asset> = store.get(&Key::Feeds).unwrap();
        let mut out = Vec::new(&env);
        for a in assets.iter() {
            out.push_back(store.get(&Key::Feed(a)).unwrap());
        }
        out
    }
}

impl Trivet {
    fn evaluate(env: &Env, feed: &Feed) -> Outcome {
        let src: Sources = env.storage().instance().get(&Key::Sources).unwrap();
        let readings = [
            sources::reflector(env, &src.reflector, &feed.reflector),
            sources::redstone(env, &src.redstone, &feed.redstone),
            sources::chainlink(env, &src.chainlink, &feed.chainlink),
        ];
        let w = &feed.windows;
        let now = env.ledger().timestamp();
        let d = decide(
            now,
            feed.tolerance_bps,
            readings,
            [w.reflector, w.redstone, w.chainlink],
        );
        Outcome {
            verdict: d.verdict,
            price: d.price,
            timestamp: d.timestamp,
            read_at: now,
            reflector: d.legs[0],
            redstone: d.legs[1],
            chainlink: d.legs[2],
        }
    }
}

fn publish(env: &Env, asset: &Asset, o: &Outcome) {
    Level {
        asset: asset.clone(),
        verdict: o.verdict,
        price: o.price,
        timestamp: o.timestamp,
        read_at: o.read_at,
        reflector: o.reflector,
        redstone: o.redstone,
        chainlink: o.chainlink,
    }
    .publish(env);
}

#[cfg(test)]
mod test;
#[cfg(test)]
mod test_aggregate;
#[cfg(test)]
mod test_contract;
#[cfg(test)]
mod test_replay;
