//! Calls to the three oracle networks. Each interface below is copied from the contract's
//! on-chain spec (`stellar contract info interface`, recorded in docs/CONTEXT.md).
//!
//! Every call goes through the generated `try_` method, so a source that reverts, returns an
//! error, or returns a value of the wrong shape yields `None` instead of aborting Trivet.

use crate::normalize::{self, Reading};
use crate::{Asset, PriceData};
use soroban_sdk::{
    contractclient, contracttype, vec, Address, BytesN, Env, String, Vec, I256, U256,
};

/// Chainlink answers are requested at this many decimals; [`normalize::chainlink`] expects it.
pub const CHAINLINK_DECIMALS: u32 = 18;

/// Reflector (SEP-40): `lastprice(asset) -> Option<PriceData>`.
#[contractclient(name = "ReflectorClient")]
pub trait ReflectorInterface {
    fn lastprice(env: Env, asset: Asset) -> Option<PriceData>;
}

/// One entry of the RedStone adapter's `read_price_data` result.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RedStonePriceData {
    pub package_timestamp: u64,
    pub price: U256,
    pub write_timestamp: u64,
}

/// RedStone multi-feed adapter: `read_price_data(feed_ids) -> Result<Vec<PriceData>, Error>`.
#[contractclient(name = "RedStoneClient")]
pub trait RedStoneInterface {
    fn read_price_data(env: Env, feed_ids: Vec<String>) -> Vec<RedStonePriceData>;
}

/// Chainlink proxy round.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ChainlinkRound {
    pub answer: I256,
    pub round_id: u64,
    pub timestamp: u64,
}

/// Chainlink Data Feeds proxy: `latest_round(data_id, decimals) -> Result<Round, ProxyReadError>`.
#[contractclient(name = "ChainlinkClient")]
pub trait ChainlinkInterface {
    fn latest_round(env: Env, data_id: BytesN<32>, decimals: u32) -> ChainlinkRound;
}

pub fn reflector(env: &Env, source: &Address, asset: &Asset) -> Option<Reading> {
    match ReflectorClient::new(env, source).try_lastprice(asset) {
        Ok(Ok(Some(p))) => normalize::reflector(p.price, p.timestamp),
        _ => None,
    }
}

pub fn redstone(env: &Env, source: &Address, feed: &String) -> Option<Reading> {
    let ids = vec![env, feed.clone()];
    match RedStoneClient::new(env, source).try_read_price_data(&ids) {
        // Exactly one entry was asked for; anything else is malformed. `try_get` (not `get`)
        // so an entry of the wrong shape is absent rather than a trap.
        Ok(Ok(list)) if list.len() == 1 => match list.try_get(0) {
            Ok(Some(d)) => normalize::redstone(&d.price, d.package_timestamp),
            _ => None,
        },
        _ => None,
    }
}

pub fn chainlink(env: &Env, source: &Address, data_id: &BytesN<32>) -> Option<Reading> {
    match ChainlinkClient::new(env, source).try_latest_round(data_id, &CHAINLINK_DECIMALS) {
        Ok(Ok(round)) => normalize::chainlink(&round.answer, round.timestamp),
        _ => None,
    }
}
