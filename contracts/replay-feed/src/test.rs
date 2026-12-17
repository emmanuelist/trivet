extern crate std;

use super::*;
use soroban_sdk::testutils::{Address as _, Events as _, Ledger as _};
use soroban_sdk::{contract, contractimpl, symbol_short, vec, Address, Env, Event, Symbol};

// The four rounds Reflector returned for USTRY in mainnet ledger 61,340,384 (E-016), oldest first.
const ROUNDS: [i128; 4] = [
    105_742_642_288_368,
    105_742_379_403_813,
    10_673_728_301_028_137,
    10_673_728_301_028_137,
];
const LIVE_XLM: i128 = 11_425_849_987_580; // a real testnet Reflector XLM reading, 14 decimals
const LIVE_USDC: i128 = 100_010_000_000_000;
const T0: u64 = 1_797_476_100;
const STEP: u64 = 60;
const HOLD: u64 = 900;

/// A stand-in for Reflector: XLM and USDC prices, or a mode that misbehaves.
#[contract]
struct MockSource;

#[contracttype]
enum MockKey {
    Mode,
}

#[contractimpl]
impl MockSource {
    pub fn set_mode(env: Env, mode: Symbol) {
        env.storage().instance().set(&MockKey::Mode, &mode);
    }
    pub fn lastprice(env: Env, asset: Asset) -> Option<PriceData> {
        let mode: Symbol = env
            .storage()
            .instance()
            .get(&MockKey::Mode)
            .unwrap_or(symbol_short!("OK"));
        if mode == symbol_short!("PANIC") {
            panic!("source reverted");
        }
        if mode == symbol_short!("NONE") {
            return None;
        }
        if mode == symbol_short!("HUGE") {
            return Some(PriceData {
                price: i128::MAX / 2,
                timestamp: env.ledger().timestamp(),
            });
        }
        let price = match asset {
            Asset::Other(s) if s == symbol_short!("XLM") => LIVE_XLM,
            Asset::Other(s) if s == symbol_short!("USDC") => LIVE_USDC,
            _ => return None,
        };
        Some(PriceData {
            price,
            timestamp: env.ledger().timestamp() - 30,
        })
    }
}

struct Setup {
    env: Env,
    feed: ReplayFeedClient<'static>,
    source: MockSourceClient<'static>,
    feed_id: Address,
    xlm: Address,
    usdc: Address,
}

fn rounds(env: &Env) -> Vec<i128> {
    let mut v = Vec::new(env);
    for r in ROUNDS {
        v.push_back(r);
    }
    v
}

fn setup() -> Setup {
    let env = Env::default();
    env.ledger().set_timestamp(T0);
    let source_id = env.register(MockSource, ());
    let xlm = Address::generate(&env);
    let usdc = Address::generate(&env);
    let listings = vec![
        &env,
        Listing {
            token: xlm.clone(),
            code: symbol_short!("XLM"),
        },
        Listing {
            token: usdc.clone(),
            code: symbol_short!("USDC"),
        },
    ];
    let feed_id = env.register(
        ReplayFeed,
        (
            source_id.clone(),
            listings,
            symbol_short!("XLM"),
            rounds(&env),
            STEP,
            HOLD,
        ),
    );
    Setup {
        feed: ReplayFeedClient::new(&env, &feed_id),
        source: MockSourceClient::new(&env, &source_id),
        feed_id,
        xlm,
        usdc,
        env,
    }
}

fn xlm_price(s: &Setup) -> i128 {
    s.feed
        .lastprice(&Asset::Other(symbol_short!("XLM")))
        .unwrap()
        .price
}

fn at(s: &Setup, t: u64) {
    s.env.ledger().set_timestamp(t);
}

#[test]
fn decimals_match_reflector() {
    assert_eq!(setup().feed.decimals(), 14);
}

#[test]
fn passes_the_source_through_before_any_replay() {
    let s = setup();
    let p = s
        .feed
        .lastprice(&Asset::Other(symbol_short!("XLM")))
        .unwrap();
    assert_eq!(
        p,
        PriceData {
            price: LIVE_XLM,
            timestamp: T0 - 30
        }
    );
    assert_eq!(
        s.feed.replay(),
        Replay {
            started: None,
            ends: None,
            round: None
        }
    );
}

#[test]
fn answers_a_token_address_as_a_blend_pool_asks() {
    let s = setup();
    assert_eq!(
        s.feed
            .lastprice(&Asset::Stellar(s.xlm.clone()))
            .unwrap()
            .price,
        LIVE_XLM
    );
    assert_eq!(
        s.feed
            .lastprice(&Asset::Stellar(s.usdc.clone()))
            .unwrap()
            .price,
        LIVE_USDC
    );
}

#[test]
fn an_unlisted_token_has_no_price() {
    let s = setup();
    assert_eq!(
        s.feed.lastprice(&Asset::Stellar(Address::generate(&s.env))),
        None
    );
}

#[test]
fn a_source_that_reverts_or_returns_nothing_gives_no_price() {
    let s = setup();
    s.source.set_mode(&symbol_short!("PANIC"));
    assert_eq!(s.feed.lastprice(&Asset::Other(symbol_short!("XLM"))), None);
    s.source.set_mode(&symbol_short!("NONE"));
    assert_eq!(s.feed.lastprice(&Asset::Stellar(s.usdc.clone())), None);
}

#[test]
fn replays_each_recorded_round_as_a_ratio_of_the_first() {
    let s = setup();
    s.feed.play();
    // Round 0 is the reference itself: the live price, unchanged.
    assert_eq!(xlm_price(&s), LIVE_XLM);
    // Round 1: the second normal round, a hair below the first.
    at(&s, T0 + STEP);
    assert_eq!(xlm_price(&s), LIVE_XLM * ROUNDS[1] / ROUNDS[0]);
    assert!(xlm_price(&s) < LIVE_XLM);
    // Rounds 2 and 3: the poisoned rounds, about 100.94 times the live price.
    at(&s, T0 + 2 * STEP);
    let poisoned = LIVE_XLM * ROUNDS[2] / ROUNDS[0];
    assert_eq!(xlm_price(&s), poisoned);
    assert_eq!(poisoned / LIVE_XLM, 100);
    at(&s, T0 + 3 * STEP + HOLD - 1);
    assert_eq!(xlm_price(&s), poisoned);
    // Other assets are never touched.
    assert_eq!(
        s.feed
            .lastprice(&Asset::Stellar(s.usdc.clone()))
            .unwrap()
            .price,
        LIVE_USDC
    );
}

#[test]
fn returns_to_passthrough_when_the_hold_ends() {
    let s = setup();
    s.feed.play();
    at(&s, T0 + 3 * STEP + HOLD);
    assert_eq!(xlm_price(&s), LIVE_XLM);
    assert_eq!(s.feed.replay().round, None);
    assert_eq!(s.feed.replay().ends, Some(T0 + 3 * STEP + HOLD));
}

#[test]
fn keeps_the_source_timestamp_during_a_replay() {
    let s = setup();
    s.feed.play();
    at(&s, T0 + 2 * STEP);
    let p = s
        .feed
        .lastprice(&Asset::Other(symbol_short!("XLM")))
        .unwrap();
    assert_eq!(p.timestamp, T0 + 2 * STEP - 30);
}

#[test]
fn cannot_be_played_twice_at_once_but_can_again_afterwards() {
    let s = setup();
    s.feed.play();
    at(&s, T0 + STEP);
    assert_eq!(s.feed.try_play(), Err(Ok(Error::AlreadyPlaying.into())));
    let later = T0 + 3 * STEP + HOLD + 5;
    at(&s, later);
    let r = s.feed.play();
    assert_eq!(r.started, Some(later));
    assert_eq!(xlm_price(&s), LIVE_XLM);
}

#[test]
fn play_publishes_what_it_replays_and_until_when() {
    let s = setup();
    s.feed.play();
    let expected = ReplayStarted {
        target: symbol_short!("XLM"),
        started: T0,
        ends: T0 + 3 * STEP + HOLD,
        rounds: rounds(&s.env),
        step: STEP,
    };
    let events = s.env.events().all().filter_by_contract(&s.feed_id);
    assert_eq!(events.events().len(), 1);
    assert_eq!(events, std::vec![expected.to_xdr(&s.env, &s.feed_id)]);
}

#[test]
fn an_overflowing_scale_gives_no_price_rather_than_a_wrong_one() {
    let s = setup();
    s.source.set_mode(&symbol_short!("HUGE"));
    s.feed.play();
    at(&s, T0 + 2 * STEP);
    assert_eq!(s.feed.lastprice(&Asset::Other(symbol_short!("XLM"))), None);
}

fn deploy(env: &Env, rounds: Vec<i128>, target: Symbol, step: u64, hold: u64) {
    let source = env.register(MockSource, ());
    let listings = vec![
        env,
        Listing {
            token: Address::generate(env),
            code: symbol_short!("XLM"),
        },
    ];
    env.register(ReplayFeed, (source, listings, target, rounds, step, hold));
}

#[test]
#[should_panic(expected = "Error(Contract, #1)")]
fn refuses_fewer_than_two_rounds() {
    let env = Env::default();
    deploy(&env, vec![&env, 1i128], symbol_short!("XLM"), STEP, HOLD);
}

#[test]
#[should_panic(expected = "Error(Contract, #1)")]
fn refuses_a_non_positive_round() {
    let env = Env::default();
    deploy(
        &env,
        vec![&env, 1i128, 0i128],
        symbol_short!("XLM"),
        STEP,
        HOLD,
    );
}

#[test]
#[should_panic(expected = "Error(Contract, #2)")]
fn refuses_a_zero_step() {
    let env = Env::default();
    let r = rounds(&env);
    deploy(&env, r, symbol_short!("XLM"), 0, HOLD);
}

#[test]
#[should_panic(expected = "Error(Contract, #3)")]
fn refuses_a_target_that_is_not_listed() {
    let env = Env::default();
    let r = rounds(&env);
    deploy(&env, r, symbol_short!("BTC"), STEP, HOLD);
}

#[test]
fn play_needs_no_authorisation() {
    let s = setup();
    // No mock_all_auths: anyone may start a replay.
    let r = s.feed.play();
    assert_eq!(r.round, Some(0));
}
