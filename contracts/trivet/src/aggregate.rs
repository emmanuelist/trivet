//! The rule: a price exists only when at least two of the three readings are fresh and agree
//! within the tolerance, measured from the median of the fresh readings. The price is the
//! median of the agreeing readings. Integers only; every step that could overflow is checked,
//! and an overflow can only ever lead to a refusal, never to a price.

use crate::normalize::Reading;
use soroban_sdk::contracttype;

/// How far ahead of the ledger a source's timestamp may be and still count as fresh. Source
/// clocks and ledger close times differ by a few seconds; anything further ahead is malformed.
pub const MAX_FUTURE_SKEW: u64 = 60;

const BPS: i128 = 10_000;

/// What happened to one network's reading.
#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum LegStatus {
    /// Fresh and within the tolerance of the median: it holds the level.
    Agrees,
    /// Fresh but outside the tolerance: overruled.
    Overruled,
    /// Returned a reading outside its freshness window (or from the future).
    Stale,
    /// Returned nothing usable: an error, no data, a malformed or non-positive value.
    Silent,
    /// The only fresh reading: there was nothing to agree with.
    Alone,
}

/// One network's reading as Trivet saw it. `price` and `timestamp` are 0 when silent.
#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Leg {
    pub status: LegStatus,
    pub price: i128,
    pub timestamp: u64,
}

/// The outcome of one decision.
#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Verdict {
    /// Two or more fresh readings agree: the pool receives their median.
    Agreed,
    /// Two or more readings were fresh, but fewer than two agree.
    RefusedWide,
    /// Fewer than two readings were fresh.
    RefusedStale,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Decision {
    pub verdict: Verdict,
    /// Median of the agreeing readings at 14 decimals; 0 when refused.
    pub price: i128,
    /// The oldest agreeing reading's timestamp (never later than `now`); 0 when refused.
    pub timestamp: u64,
    /// Reflector, RedStone, Chainlink, in that order.
    pub legs: [Leg; 3],
}

/// Floor of the mean of two non-negative values, without overflow.
fn mean2(a: i128, b: i128) -> i128 {
    a / 2 + b / 2 + (a % 2 + b % 2) / 2
}

fn median(values: &mut [i128]) -> i128 {
    values.sort_unstable();
    match values.len() {
        2 => mean2(values[0], values[1]),
        3 => values[1],
        _ => unreachable!("median is only taken of two or three readings"),
    }
}

/// `|v - m| <= m * tol_bps / 10_000`, cross-multiplied so no precision is lost. If either side
/// overflows, agreement cannot be shown, so the reading does not agree.
fn within(v: i128, m: i128, tol_bps: u32) -> bool {
    let diff = (v - m).abs(); // v and m are positive, so this cannot overflow
    match (diff.checked_mul(BPS), m.checked_mul(tol_bps as i128)) {
        (Some(lhs), Some(rhs)) => lhs <= rhs,
        _ => false,
    }
}

pub fn decide(
    now: u64,
    tol_bps: u32,
    readings: [Option<Reading>; 3],
    windows: [u64; 3],
) -> Decision {
    let mut legs = [Leg {
        status: LegStatus::Silent,
        price: 0,
        timestamp: 0,
    }; 3];
    let mut fresh = [false; 3];
    for i in 0..3 {
        if let Some(r) = readings[i] {
            let ahead = r.timestamp > now.saturating_add(MAX_FUTURE_SKEW);
            let age = now.saturating_sub(r.timestamp);
            fresh[i] = !ahead && age <= windows[i];
            legs[i] = Leg {
                status: if fresh[i] {
                    LegStatus::Alone
                } else {
                    LegStatus::Stale
                },
                price: r.price,
                timestamp: r.timestamp,
            };
        }
    }

    let n_fresh = fresh.iter().filter(|f| **f).count();
    if n_fresh < 2 {
        return refused(Verdict::RefusedStale, legs);
    }

    let mut buf = [0i128; 3];
    let mut k = 0;
    for i in 0..3 {
        if fresh[i] {
            buf[k] = legs[i].price;
            k += 1;
        }
    }
    let m = median(&mut buf[..k]);

    let mut agreeing = [0i128; 3];
    let mut n_agree = 0;
    let mut oldest = u64::MAX;
    for i in 0..3 {
        if !fresh[i] {
            continue;
        }
        if within(legs[i].price, m, tol_bps) {
            legs[i].status = LegStatus::Agrees;
            agreeing[n_agree] = legs[i].price;
            n_agree += 1;
            oldest = oldest.min(legs[i].timestamp.min(now));
        } else {
            legs[i].status = LegStatus::Overruled;
        }
    }

    if n_agree < 2 {
        return refused(Verdict::RefusedWide, legs);
    }
    Decision {
        verdict: Verdict::Agreed,
        price: median(&mut agreeing[..n_agree]),
        timestamp: oldest,
        legs,
    }
}

fn refused(verdict: Verdict, legs: [Leg; 3]) -> Decision {
    Decision {
        verdict,
        price: 0,
        timestamp: 0,
        legs,
    }
}
