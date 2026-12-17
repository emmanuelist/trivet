extern crate std;

use crate::normalize::{chainlink, redstone, reflector, Reading};
use crate::{Trivet, TrivetClient, DECIMALS};
use soroban_sdk::{Env, I256, U256};

#[test]
fn decimals_is_fourteen() {
    let env = Env::default();
    let id = env.register(Trivet, ());
    assert_eq!(TrivetClient::new(&env, &id).decimals(), DECIMALS);
    assert_eq!(DECIMALS, 14);
}

// XLM readings logged from the three testnet sources in the same pass (2026-12-11 22:49 UTC).
#[test]
fn real_xlm_readings_land_on_one_scale() {
    let env = Env::default();
    let r = reflector(12_304_531_996_547, 1_797_029_100).unwrap();
    let s = redstone(&U256::from_u128(&env, 12_290_160), 1_797_028_510_000).unwrap();
    let c = chainlink(
        &I256::from_i128(&env, 122_678_740_633_610_900),
        1_797_028_199,
    )
    .unwrap();
    assert_eq!(
        r,
        Reading {
            price: 12_304_531_996_547,
            timestamp: 1_797_029_100
        }
    );
    assert_eq!(
        s,
        Reading {
            price: 12_290_160_000_000,
            timestamp: 1_797_028_510
        }
    );
    assert_eq!(
        c,
        Reading {
            price: 12_267_874_063_361,
            timestamp: 1_797_028_199
        }
    );
}

#[test]
fn redstone_milliseconds_become_seconds() {
    let env = Env::default();
    let s = redstone(&U256::from_u128(&env, 1), 1_797_028_510_999).unwrap();
    assert_eq!(s.timestamp, 1_797_028_510);
}

#[test]
fn non_positive_prices_are_absent() {
    let env = Env::default();
    assert_eq!(reflector(0, 1), None);
    assert_eq!(reflector(-1, 1), None);
    assert_eq!(redstone(&U256::from_u128(&env, 0), 1_000), None);
    assert_eq!(chainlink(&I256::from_i128(&env, -5), 1), None);
    // Below 10^-14 after conversion: rounds to zero, so absent rather than a zero price.
    assert_eq!(chainlink(&I256::from_i128(&env, 9_999), 1), None);
}

#[test]
fn overflowing_readings_are_absent() {
    let env = Env::default();
    // Too large for u128.
    let huge = U256::from_parts(&env, 1, 0, 0, 0);
    assert_eq!(redstone(&huge, 1_000), None);
    // Fits u128, overflows when scaled by 10^6.
    assert_eq!(
        redstone(&U256::from_u128(&env, u128::MAX / 10), 1_000),
        None
    );
    // Fits the scaled u128 but not i128.
    assert_eq!(
        redstone(
            &U256::from_u128(&env, (i128::MAX as u128) / 1_000_000 + 1),
            1_000
        ),
        None
    );
    // Too large for i128.
    let big = I256::from_parts(&env, 1, 0, 0, 0);
    assert_eq!(chainlink(&big, 1), None);
}
