//! Converts each source's reading to Trivet's scale: price at 14 decimal places as `i128`,
//! timestamp in seconds. Every conversion is checked; a reading that cannot be represented
//! exactly enough, or is not a positive price, becomes `None` and counts as absent.

use soroban_sdk::{I256, U256};

/// A source reading on Trivet's scale.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Reading {
    /// Price at 14 decimal places.
    pub price: i128,
    /// Unix time in seconds.
    pub timestamp: u64,
}

/// RedStone's adapter publishes 8 decimal places: multiply by 10^6 to reach 14.
const REDSTONE_SCALE_UP: u128 = 1_000_000;
/// Chainlink is read at 18 decimal places: divide by 10^4 to reach 14. The four digits
/// dropped are below 10^-14 of a dollar.
const CHAINLINK_SCALE_DOWN: i128 = 10_000;

fn positive(price: i128, timestamp: u64) -> Option<Reading> {
    (price > 0).then_some(Reading { price, timestamp })
}

/// Reflector `lastprice`: already 14 decimal places, timestamp in seconds.
pub fn reflector(price: i128, timestamp: u64) -> Option<Reading> {
    positive(price, timestamp)
}

/// RedStone adapter `read_price_data`: `U256` price at 8 decimal places, `package_timestamp`
/// in milliseconds.
pub fn redstone(price: &U256, package_timestamp_ms: u64) -> Option<Reading> {
    let scaled = price.to_u128()?.checked_mul(REDSTONE_SCALE_UP)?;
    positive(i128::try_from(scaled).ok()?, package_timestamp_ms / 1000)
}

/// Chainlink proxy `latest_round(data_id, 18)`: `I256` answer at 18 decimal places,
/// timestamp in seconds.
pub fn chainlink(answer: &I256, timestamp: u64) -> Option<Reading> {
    positive(answer.to_i128()? / CHAINLINK_SCALE_DOWN, timestamp)
}
