//! The contract end to end against stand-in sources. Each stand-in checks that it is called
//! with the right identifier, feed and decimals, and answers in its network's native units
//! (Reflector 14 dp / seconds, RedStone 8 dp U256 / milliseconds, Chainlink 18 dp I256 /
//! seconds), so a unit mix-up fails here.

extern crate std;

use crate::aggregate::{Leg, LegStatus, Verdict};
use crate::sources::{ChainlinkRound, RedStonePriceData};
use crate::{
    Asset, Error, Feed, Level, PriceData, Sources, Trivet, TrivetClient, Windows, DECIMALS,
};
use soroban_sdk::testutils::{Address as _, Events as _, Ledger as _};
use soroban_sdk::{
    contract, contractimpl, vec, Address, BytesN, Env, Event as _, String, Symbol, Vec, I256, U256,
};

pub(crate) const NOW: u64 = 1_797_462_559;
pub(crate) const MODE_OK: u32 = 0;
const MODE_NONE: u32 = 1; // Reflector: None · RedStone: empty list
const MODE_REVERT: u32 = 2;
const MODE_TWO: u32 = 3; // RedStone: two entries for one feed

fn xlm_chainlink_id(env: &Env) -> BytesN<32> {
    let mut b = [0u8; 32];
    b[..8].copy_from_slice(&[0x01, 0x7b, 0xe2, 0xf5, 0x5a, 0x00, 0x03, 0x32]);
    BytesN::from_array(env, &b)
}

// ---------------------------------------------------------------- stand-in sources

#[contract]
pub struct MockReflector;

#[contractimpl]
impl MockReflector {
    pub fn set(env: Env, mode: u32, price: i128, timestamp: u64) {
        env.storage()
            .instance()
            .set(&0u32, &(mode, price, timestamp));
    }
    pub fn lastprice(env: Env, asset: Asset) -> Option<PriceData> {
        assert_eq!(
            asset,
            Asset::Other(Symbol::new(&env, "XLM")),
            "wrong Reflector asset id"
        );
        let (mode, price, timestamp): (u32, i128, u64) =
            env.storage().instance().get(&0u32).unwrap();
        match mode {
            MODE_OK => Some(PriceData { price, timestamp }),
            MODE_NONE => None,
            _ => panic!("source reverted"),
        }
    }
}

#[contract]
pub struct MockRedStone;

#[contractimpl]
impl MockRedStone {
    pub fn set(env: Env, mode: u32, price: u128, package_timestamp_ms: u64) {
        env.storage()
            .instance()
            .set(&0u32, &(mode, price, package_timestamp_ms));
    }
    pub fn read_price_data(env: Env, feed_ids: Vec<String>) -> Vec<RedStonePriceData> {
        assert_eq!(
            feed_ids,
            vec![&env, String::from_str(&env, "XLM")],
            "wrong RedStone feed id"
        );
        let (mode, price, ts): (u32, u128, u64) = env.storage().instance().get(&0u32).unwrap();
        let entry = RedStonePriceData {
            package_timestamp: ts,
            price: U256::from_u128(&env, price),
            write_timestamp: ts + 2_000,
        };
        match mode {
            MODE_OK => vec![&env, entry],
            MODE_NONE => Vec::new(&env),
            MODE_TWO => vec![&env, entry.clone(), entry],
            _ => panic!("source reverted"),
        }
    }
}

#[contract]
pub struct MockChainlink;

#[contractimpl]
impl MockChainlink {
    pub fn set(env: Env, mode: u32, answer: i128, timestamp: u64) {
        env.storage()
            .instance()
            .set(&0u32, &(mode, answer, timestamp));
    }
    pub fn latest_round(env: Env, data_id: BytesN<32>, decimals: u32) -> ChainlinkRound {
        assert_eq!(data_id, xlm_chainlink_id(&env), "wrong Chainlink data id");
        assert_eq!(decimals, 18, "Chainlink must be read at 18 decimals");
        let (mode, answer, timestamp): (u32, i128, u64) =
            env.storage().instance().get(&0u32).unwrap();
        match mode {
            MODE_OK => ChainlinkRound {
                answer: I256::from_i128(&env, answer),
                round_id: 1,
                timestamp,
            },
            _ => panic!("source reverted"),
        }
    }
}

/// Answers every source call with a value of the wrong shape.
#[contract]
pub struct MockMalformed;

#[contractimpl]
impl MockMalformed {
    pub fn lastprice(_env: Env, _asset: Asset) -> u32 {
        7
    }
    pub fn read_price_data(env: Env, _feed_ids: Vec<String>) -> Vec<u32> {
        vec![&env, 7]
    }
    pub fn latest_round(env: Env, _data_id: BytesN<32>, _decimals: u32) -> String {
        String::from_str(&env, "seven")
    }
}

// ---------------------------------------------------------------- setup

struct World<'a> {
    env: Env,
    trivet: TrivetClient<'a>,
    id: Address,
    token: Asset,
    refl: MockReflectorClient<'a>,
    rs: MockRedStoneClient<'a>,
    cl: MockChainlinkClient<'a>,
}

pub(crate) fn xlm_feed(env: &Env, token: &Asset) -> Feed {
    Feed {
        asset: token.clone(),
        reflector: Asset::Other(Symbol::new(env, "XLM")),
        redstone: String::from_str(env, "XLM"),
        chainlink: xlm_chainlink_id(env),
        windows: Windows {
            reflector: 900,
            redstone: 5 * 3600,
            chainlink: 6 * 3600,
        },
        tolerance_bps: 50,
    }
}

fn world<'a>() -> World<'a> {
    let env = Env::default();
    env.ledger().set_timestamp(NOW);
    let refl = env.register(MockReflector, ());
    let rs = env.register(MockRedStone, ());
    let cl = env.register(MockChainlink, ());
    let token = Asset::Stellar(Address::generate(&env));
    let sources = Sources {
        reflector: refl.clone(),
        redstone: rs.clone(),
        chainlink: cl.clone(),
    };
    let id = env.register(Trivet, (sources, vec![&env, xlm_feed(&env, &token)]));
    let w = World {
        trivet: TrivetClient::new(&env, &id),
        refl: MockReflectorClient::new(&env, &refl),
        rs: MockRedStoneClient::new(&env, &rs),
        cl: MockChainlinkClient::new(&env, &cl),
        id,
        token,
        env,
    };
    // The last pass of the testnet feed log (16 Dec 2026 23:09 UTC), in each network's units.
    w.refl.set(&MODE_OK, &11_304_448_336_415, &(NOW - 259));
    w.rs.set(&MODE_OK, &11_294_148, &((NOW - 4_570) * 1000));
    w.cl.set(&MODE_OK, &112_995_689_620_379_300, &(NOW - 4_580));
    w
}

fn leg(status: LegStatus, price: i128, timestamp: u64) -> Leg {
    Leg {
        status,
        price,
        timestamp,
    }
}

// ---------------------------------------------------------------- tests

#[test]
fn decimals_is_fourteen() {
    let w = world();
    assert_eq!(w.trivet.decimals(), DECIMALS);
    assert_eq!(DECIMALS, 14);
}

#[test]
fn real_readings_in_native_units_give_their_median() {
    let w = world();
    assert_eq!(
        w.trivet.lastprice(&w.token),
        Some(PriceData {
            price: 11_299_568_962_037,
            timestamp: NOW - 4_580
        })
    );
}

#[test]
fn every_price_is_an_event_with_the_three_readings() {
    let w = world();
    w.trivet.lastprice(&w.token);
    let expected = Level {
        asset: w.token.clone(),
        verdict: Verdict::Agreed,
        price: 11_299_568_962_037,
        timestamp: NOW - 4_580,
        read_at: NOW,
        reflector: leg(LegStatus::Agrees, 11_304_448_336_415, NOW - 259),
        redstone: leg(LegStatus::Agrees, 11_294_148_000_000, NOW - 4_570),
        chainlink: leg(LegStatus::Agrees, 11_299_568_962_037, NOW - 4_580),
    };
    assert_eq!(
        w.env.events().all().filter_by_contract(&w.id),
        [expected.to_xdr(&w.env, &w.id)]
    );
}

// 22 Feb 2026: one network passes through a price pushed about 100x.
#[test]
fn one_network_pushed_100x_is_overruled_and_the_pool_still_gets_the_honest_price() {
    let w = world();
    w.refl.set(&MODE_OK, &1_130_444_833_641_500, &(NOW - 60));
    let p = w.trivet.lastprice(&w.token).unwrap();
    assert_eq!(p.price, (11_294_148_000_000 + 11_299_568_962_037) / 2);
    assert_eq!(
        w.trivet.record(&w.token).reflector.status,
        LegStatus::Overruled
    );
}

#[test]
fn disagreement_returns_no_price_and_records_the_refusal() {
    let w = world();
    // Three readings 2% apart: none within ±0.5% of the middle one.
    w.refl.set(&MODE_OK, &11_000_000_000_000, &(NOW - 60));
    w.rs.set(&MODE_OK, &11_220_000, &((NOW - 60) * 1000));
    w.cl.set(&MODE_OK, &114_444_000_000_000_000, &(NOW - 60));
    assert_eq!(w.trivet.lastprice(&w.token), None);
    let o = w.trivet.record(&w.token);
    assert_eq!(o.verdict, Verdict::RefusedWide);
    assert_eq!((o.price, o.timestamp), (0, 0));
    let last = Level {
        asset: w.token.clone(),
        verdict: Verdict::RefusedWide,
        price: 0,
        timestamp: 0,
        read_at: NOW,
        reflector: o.reflector,
        redstone: o.redstone,
        chainlink: o.chainlink,
    };
    let events = w.env.events().all().filter_by_contract(&w.id);
    assert_eq!(events.events().last().unwrap(), &last.to_xdr(&w.env, &w.id));
}

#[test]
fn stale_readings_return_no_price() {
    let w = world();
    w.refl.set(&MODE_OK, &11_304_448_336_415, &(NOW - 901));
    w.rs.set(&MODE_OK, &11_294_148, &((NOW - 5 * 3600 - 1) * 1000));
    assert_eq!(w.trivet.lastprice(&w.token), None);
    assert_eq!(w.trivet.record(&w.token).verdict, Verdict::RefusedStale);
}

// The units trap: RedStone timestamps are milliseconds. Read as seconds they would sit ~56,000
// years in the future and the reading would never be fresh.
#[test]
fn redstone_milliseconds_are_read_as_seconds_end_to_end() {
    let w = world();
    w.refl.set(&MODE_REVERT, &0, &0);
    let o = w.trivet.record(&w.token);
    assert_eq!(o.redstone.timestamp, NOW - 4_570);
    assert_eq!(o.redstone.status, LegStatus::Agrees);
    assert_eq!(o.verdict, Verdict::Agreed);
}

#[test]
fn a_reverting_network_counts_as_silent_and_never_aborts_the_call() {
    for silent in 0..3 {
        let w = world();
        match silent {
            0 => w.refl.set(&MODE_REVERT, &0, &0),
            1 => w.rs.set(&MODE_REVERT, &0, &0),
            _ => w.cl.set(&MODE_REVERT, &0, &0),
        }
        let o = w.trivet.record(&w.token);
        let legs = [o.reflector, o.redstone, o.chainlink];
        assert_eq!(legs[silent].status, LegStatus::Silent, "source {silent}");
        assert_eq!(
            o.verdict,
            Verdict::Agreed,
            "two networks still agree when {silent} reverts"
        );
        assert!(w.trivet.lastprice(&w.token).is_some());
    }
}

#[test]
fn empty_and_none_answers_count_as_silent() {
    let w = world();
    w.refl.set(&MODE_NONE, &0, &0);
    w.rs.set(&MODE_NONE, &0, &0);
    let o = w.trivet.record(&w.token);
    assert_eq!(o.reflector.status, LegStatus::Silent);
    assert_eq!(o.redstone.status, LegStatus::Silent);
    assert_eq!(o.chainlink.status, LegStatus::Alone);
    assert_eq!(o.verdict, Verdict::RefusedStale);
    assert_eq!(w.trivet.lastprice(&w.token), None);
}

#[test]
fn a_redstone_answer_with_extra_entries_is_malformed() {
    let w = world();
    w.rs.set(&MODE_TWO, &11_294_148, &((NOW - 60) * 1000));
    assert_eq!(w.trivet.record(&w.token).redstone.status, LegStatus::Silent);
}

#[test]
fn malformed_answers_from_every_network_are_silent_and_refused() {
    let env = Env::default();
    env.ledger().set_timestamp(NOW);
    let bad = env.register(MockMalformed, ());
    let token = Asset::Stellar(Address::generate(&env));
    let sources = Sources {
        reflector: bad.clone(),
        redstone: bad.clone(),
        chainlink: bad,
    };
    let id = env.register(Trivet, (sources, vec![&env, xlm_feed(&env, &token)]));
    let t = TrivetClient::new(&env, &id);
    let o = t.record(&token);
    assert_eq!(o.verdict, Verdict::RefusedStale);
    assert_eq!(
        [o.reflector.status, o.redstone.status, o.chainlink.status],
        [LegStatus::Silent; 3]
    );
    assert_eq!(t.lastprice(&token), None);
}

#[test]
fn a_non_positive_price_is_silent() {
    let w = world();
    w.cl.set(&MODE_OK, &-1, &(NOW - 60));
    w.refl.set(&MODE_OK, &0, &(NOW - 60));
    let o = w.trivet.record(&w.token);
    assert_eq!(o.reflector.status, LegStatus::Silent);
    assert_eq!(o.chainlink.status, LegStatus::Silent);
    assert_eq!(o.verdict, Verdict::RefusedStale);
}

#[test]
fn an_unknown_asset_has_no_price_and_cannot_be_recorded() {
    let w = world();
    let other = Asset::Stellar(Address::generate(&w.env));
    assert_eq!(w.trivet.lastprice(&other), None);
    assert_eq!(
        w.trivet.try_record(&other),
        Err(Ok(soroban_sdk::Error::from(Error::UnknownAsset)))
    );
}

#[test]
fn configuration_reads_back_as_deployed() {
    let w = world();
    let s = w.trivet.sources();
    assert_eq!(s.reflector, w.refl.address);
    assert_eq!(s.redstone, w.rs.address);
    assert_eq!(s.chainlink, w.cl.address);
    assert_eq!(w.trivet.feeds(), vec![&w.env, xlm_feed(&w.env, &w.token)]);
}

fn deploy_with(feeds: impl FnOnce(&Env, &Asset) -> Vec<Feed>) {
    let env = Env::default();
    let token = Asset::Stellar(Address::generate(&env));
    let sources = Sources {
        reflector: Address::generate(&env),
        redstone: Address::generate(&env),
        chainlink: Address::generate(&env),
    };
    let f = feeds(&env, &token);
    env.register(Trivet, (sources, f));
}

#[test]
#[should_panic(expected = "Error(Contract, #1)")]
fn deploying_without_feeds_is_refused() {
    deploy_with(|env, _| Vec::new(env));
}

#[test]
#[should_panic(expected = "Error(Contract, #2)")]
fn deploying_the_same_asset_twice_is_refused() {
    deploy_with(|env, t| vec![env, xlm_feed(env, t), xlm_feed(env, t)]);
}

#[test]
#[should_panic(expected = "Error(Contract, #3)")]
fn a_zero_tolerance_is_refused() {
    deploy_with(|env, t| {
        let mut f = xlm_feed(env, t);
        f.tolerance_bps = 0;
        vec![env, f]
    });
}

#[test]
#[should_panic(expected = "Error(Contract, #3)")]
fn a_tolerance_above_ten_percent_is_refused() {
    deploy_with(|env, t| {
        let mut f = xlm_feed(env, t);
        f.tolerance_bps = 1_001;
        vec![env, f]
    });
}

#[test]
#[should_panic(expected = "Error(Contract, #4)")]
fn a_window_longer_than_a_day_is_refused() {
    deploy_with(|env, t| {
        let mut f = xlm_feed(env, t);
        f.windows.chainlink = 86_401;
        vec![env, f]
    });
}

#[test]
#[should_panic(expected = "Error(Contract, #4)")]
fn a_zero_window_is_refused() {
    deploy_with(|env, t| {
        let mut f = xlm_feed(env, t);
        f.windows.reflector = 0;
        vec![env, f]
    });
}
