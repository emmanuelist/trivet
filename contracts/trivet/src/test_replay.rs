//! The 22 Feb 2026 jump, replayed against Trivet. ReplayFeed sits in Reflector's slot and
//! multiplies the live XLM price by the recorded rounds' ratios (about 100.94 at the poisoned
//! rounds). A pool priced by ReplayFeed alone sees the jump; Trivet overrules the poisoned leg
//! and keeps the price that RedStone and Chainlink agree on.

extern crate std;

use crate::aggregate::{LegStatus, Verdict};
use crate::test_contract::{
    xlm_feed, MockChainlink, MockChainlinkClient, MockRedStone, MockRedStoneClient, MockReflector,
    MockReflectorClient, MODE_OK, NOW,
};
use crate::{Asset, Sources, Trivet, TrivetClient};
use replay_feed::{Listing, ReplayFeed, ReplayFeedClient};
use soroban_sdk::testutils::{Address as _, Ledger as _};
use soroban_sdk::{vec, Address, Env, Symbol};

/// Reflector's four USTRY rounds in mainnet ledger 61,340,384 (E-016), oldest first.
const ROUNDS: [i128; 4] = [
    105_742_642_288_368,
    105_742_379_403_813,
    10_673_728_301_028_137,
    10_673_728_301_028_137,
];
const STEP: u64 = 60;
const HOLD: u64 = 900;
const LIVE_REFLECTOR: i128 = 11_304_448_336_415;

#[test]
fn trivet_overrules_the_replayed_jump_that_a_single_feed_passes_through() {
    let env = Env::default();
    env.ledger().set_timestamp(NOW);
    let token_id = Address::generate(&env);
    let token = Asset::Stellar(token_id.clone());

    let refl = env.register(MockReflector, ());
    let rs = env.register(MockRedStone, ());
    let cl = env.register(MockChainlink, ());
    let mut rounds = soroban_sdk::Vec::new(&env);
    for r in ROUNDS {
        rounds.push_back(r);
    }
    let listings = vec![
        &env,
        Listing {
            token: token_id.clone(),
            code: Symbol::new(&env, "XLM"),
        },
    ];
    let replay_id = env.register(
        ReplayFeed,
        (
            refl.clone(),
            listings,
            Symbol::new(&env, "XLM"),
            rounds,
            STEP,
            HOLD,
        ),
    );
    let sources = Sources {
        reflector: replay_id.clone(),
        redstone: rs.clone(),
        chainlink: cl.clone(),
    };
    let trivet_id = env.register(Trivet, (sources, vec![&env, xlm_feed(&env, &token)]));
    let trivet = TrivetClient::new(&env, &trivet_id);
    let replay = ReplayFeedClient::new(&env, &replay_id);

    // Live readings from the testnet feed log, in each network's units.
    MockReflectorClient::new(&env, &refl).set(&MODE_OK, &LIVE_REFLECTOR, &(NOW - 259));
    MockRedStoneClient::new(&env, &rs).set(&MODE_OK, &11_294_148, &((NOW - 4_570) * 1000));
    MockChainlinkClient::new(&env, &cl).set(&MODE_OK, &112_995_689_620_379_300, &(NOW - 4_580));

    let honest = trivet.record(&token);
    assert_eq!(honest.verdict, Verdict::Agreed);

    // Start the replay and move to the first poisoned round.
    replay.play();
    env.ledger().set_timestamp(NOW + 2 * STEP);

    // A pool priced by ReplayFeed alone reads the jump: about 100.94 times the live price.
    let single = replay
        .lastprice(&replay_feed::Asset::Stellar(token_id))
        .unwrap();
    let poisoned = LIVE_REFLECTOR * ROUNDS[2] / ROUNDS[0];
    assert_eq!(single.price, poisoned);
    assert_eq!(single.price / LIVE_REFLECTOR, 100);

    // Trivet sees the same reading in Reflector's slot, overrules it, and keeps the price.
    let o = trivet.record(&token);
    assert_eq!(o.verdict, Verdict::Agreed);
    assert_eq!(o.reflector.status, LegStatus::Overruled);
    assert_eq!(o.reflector.price, poisoned);
    assert_eq!(o.redstone.status, LegStatus::Agrees);
    assert_eq!(o.chainlink.status, LegStatus::Agrees);
    // The median of the two agreeing readings: RedStone 11,294,148,000,000 and Chainlink
    // 11,299,568,962,037, i.e. about 0.11297 USD, against 11.4 USD from the single feed.
    assert_eq!(o.price, (11_294_148_000_000 + 11_299_568_962_037) / 2);
    assert!(single.price > o.price * 100);
}
