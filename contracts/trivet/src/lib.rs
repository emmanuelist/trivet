#![no_std]
//! Trivet: a SEP-40 price oracle for Stellar lending pools that returns a price only when
//! two of three separately operated oracle networks (Reflector, RedStone, Chainlink) are
//! fresh and agree, and returns no price otherwise.

use soroban_sdk::{contract, contractimpl, contracttype, Address, Env, Symbol};

pub mod normalize;

/// Decimal places of every price Trivet returns. Matches Reflector's scale, so its readings
/// need no conversion; RedStone and Chainlink readings are converted in [`normalize`].
pub const DECIMALS: u32 = 14;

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

#[contract]
pub struct Trivet;

#[contractimpl]
impl Trivet {
    /// SEP-40: the number of decimal places in every returned price.
    pub fn decimals(_env: Env) -> u32 {
        DECIMALS
    }
}

#[cfg(test)]
mod test;
