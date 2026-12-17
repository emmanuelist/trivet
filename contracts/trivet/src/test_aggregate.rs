//! The aggregation rule, tested without any contracts: two of three fresh readings must agree
//! within the tolerance, measured from their median, or there is no price.

use crate::aggregate::{decide, Leg, LegStatus, Verdict};
use crate::normalize::Reading;

const NOW: u64 = 1_797_462_559;
const TOL: u32 = 50; // ±0.5%
const WIN: [u64; 3] = [900, 5 * 3600, 6 * 3600]; // Reflector, RedStone, Chainlink (XLM, D-003)

fn r(price: i128, age: u64) -> Option<Reading> {
    Some(Reading {
        price,
        timestamp: NOW - age,
    })
}

fn statuses(legs: &[Leg; 3]) -> [LegStatus; 3] {
    [legs[0].status, legs[1].status, legs[2].status]
}

// The last pass of the testnet feed log (16 Dec 2026 23:09 UTC), on Trivet's 14-decimal scale.
#[test]
fn three_close_readings_agree_on_their_median() {
    let d = decide(
        NOW,
        TOL,
        [
            r(11_304_448_336_415, 259),
            r(11_294_148_000_000, 4_570),
            r(11_299_568_962_037, 4_580),
        ],
        WIN,
    );
    assert_eq!(d.verdict, Verdict::Agreed);
    assert_eq!(d.price, 11_299_568_962_037);
    assert_eq!(
        d.timestamp,
        NOW - 4_580,
        "the oldest agreeing reading dates the price"
    );
    assert_eq!(statuses(&d.legs), [LegStatus::Agrees; 3]);
}

// The one logged XLM read with a leg outside ±0.5% (15 Dec 2026 07:03 UTC): Reflector −0.53%.
#[test]
fn a_reading_outside_the_marks_is_overruled_and_two_still_price() {
    let d = decide(
        NOW,
        TOL,
        [
            r(11_735_000_000_000, 214),
            r(11_797_800_000_000, 56),
            r(11_803_200_000_000, 50),
        ],
        WIN,
    );
    assert_eq!(d.verdict, Verdict::Agreed);
    assert_eq!(
        statuses(&d.legs),
        [LegStatus::Overruled, LegStatus::Agrees, LegStatus::Agrees]
    );
    // The median of the two agreeing readings.
    assert_eq!(d.price, 11_800_500_000_000);
}

// 22 Feb 2026: one source passes through a price pushed about 100x. It is outvoted.
#[test]
fn one_source_pushed_100x_is_outvoted() {
    let d = decide(
        NOW,
        TOL,
        [
            r(1_130_000_000_000_000, 60),
            r(11_300_000_000_000, 60),
            r(11_310_000_000_000, 60),
        ],
        WIN,
    );
    assert_eq!(d.verdict, Verdict::Agreed);
    assert_eq!(d.legs[0].status, LegStatus::Overruled);
    assert_eq!(d.price, 11_305_000_000_000);
}

#[test]
fn three_readings_that_all_disagree_are_refused_wide() {
    let d = decide(
        NOW,
        TOL,
        [
            r(10_000_000_000_000, 60),
            r(11_000_000_000_000, 60),
            r(12_000_000_000_000, 60),
        ],
        WIN,
    );
    assert_eq!(d.verdict, Verdict::RefusedWide);
    assert_eq!(d.price, 0);
    assert_eq!(d.timestamp, 0);
    assert_eq!(
        statuses(&d.legs),
        [
            LegStatus::Overruled,
            LegStatus::Agrees,
            LegStatus::Overruled
        ],
        "the median agrees only with itself, which is not two"
    );
}

#[test]
fn two_fresh_readings_that_disagree_are_refused_wide() {
    // 1.2% apart: each is 0.6% from their mean, outside ±0.5%.
    let d = decide(
        NOW,
        TOL,
        [r(10_000_000_000_000, 60), r(10_120_000_000_000, 60), None],
        WIN,
    );
    assert_eq!(d.verdict, Verdict::RefusedWide);
    assert_eq!(
        statuses(&d.legs),
        [
            LegStatus::Overruled,
            LegStatus::Overruled,
            LegStatus::Silent
        ]
    );
}

#[test]
fn two_fresh_readings_that_agree_price_without_the_third() {
    let d = decide(
        NOW,
        TOL,
        [None, r(10_000_000_000_000, 60), r(10_080_000_000_000, 60)],
        WIN,
    );
    assert_eq!(d.verdict, Verdict::Agreed);
    assert_eq!(d.price, 10_040_000_000_000);
    assert_eq!(d.legs[0].status, LegStatus::Silent);
}

#[test]
fn the_tolerance_boundary_is_inclusive() {
    // Exactly 0.5% each side of the mean 10_000: agrees.
    let d = decide(
        NOW,
        TOL,
        [r(9_950_000_000_000, 60), r(10_050_000_000_000, 60), None],
        WIN,
    );
    assert_eq!(d.verdict, Verdict::Agreed);
    // One unit past it: refused.
    let d = decide(
        NOW,
        TOL,
        [r(9_949_999_999_999, 60), r(10_050_000_000_001, 60), None],
        WIN,
    );
    assert_eq!(d.verdict, Verdict::RefusedWide);
}

#[test]
fn readings_past_their_window_are_stale_and_two_stale_refuse() {
    let d = decide(
        NOW,
        TOL,
        [
            r(11_300_000_000_000, 901), // Reflector window is 900 s
            r(11_300_000_000_000, 5 * 3600 + 1),
            r(11_300_000_000_000, 60),
        ],
        WIN,
    );
    assert_eq!(d.verdict, Verdict::RefusedStale);
    assert_eq!(
        statuses(&d.legs),
        [LegStatus::Stale, LegStatus::Stale, LegStatus::Alone]
    );
}

#[test]
fn a_reading_exactly_at_its_window_is_fresh() {
    let d = decide(
        NOW,
        TOL,
        [
            r(11_300_000_000_000, 900),
            r(11_300_000_000_000, 5 * 3600),
            None,
        ],
        WIN,
    );
    assert_eq!(d.verdict, Verdict::Agreed);
}

#[test]
fn windows_are_per_source() {
    // 2 hours old: stale for Reflector (15 min), fresh for RedStone (5 h) and Chainlink (6 h).
    let d = decide(
        NOW,
        TOL,
        [
            r(11_300_000_000_000, 7_200),
            r(11_300_000_000_000, 7_200),
            r(11_300_000_000_000, 7_200),
        ],
        WIN,
    );
    assert_eq!(d.verdict, Verdict::Agreed);
    assert_eq!(
        statuses(&d.legs),
        [LegStatus::Stale, LegStatus::Agrees, LegStatus::Agrees]
    );
}

#[test]
fn all_silent_is_refused_stale() {
    let d = decide(NOW, TOL, [None, None, None], WIN);
    assert_eq!(d.verdict, Verdict::RefusedStale);
    assert_eq!(statuses(&d.legs), [LegStatus::Silent; 3]);
}

#[test]
fn one_fresh_reading_alone_never_prices() {
    let d = decide(NOW, TOL, [r(11_300_000_000_000, 60), None, None], WIN);
    assert_eq!(d.verdict, Verdict::RefusedStale);
    assert_eq!(d.legs[0].status, LegStatus::Alone);
    assert_eq!(d.price, 0);
}

#[test]
fn a_reading_from_the_future_is_not_fresh() {
    let ahead = Some(Reading {
        price: 11_300_000_000_000,
        timestamp: NOW + 61,
    });
    let d = decide(NOW, TOL, [ahead, r(11_300_000_000_000, 60), None], WIN);
    assert_eq!(d.legs[0].status, LegStatus::Stale);
    assert_eq!(d.verdict, Verdict::RefusedStale);
    // Up to a minute ahead is accepted: source clocks and ledger close times differ slightly.
    let near = Some(Reading {
        price: 11_300_000_000_000,
        timestamp: NOW + 60,
    });
    let d = decide(NOW, TOL, [near, r(11_300_000_000_000, 60), None], WIN);
    assert_eq!(d.verdict, Verdict::Agreed);
    assert_eq!(d.timestamp, NOW - 60);
}

#[test]
fn legs_keep_their_readings_for_the_record() {
    let d = decide(NOW, TOL, [r(7, 10), None, r(9, 10_000_000)], WIN);
    assert_eq!(d.legs[0].price, 7);
    assert_eq!(d.legs[0].timestamp, NOW - 10);
    assert_eq!((d.legs[1].price, d.legs[1].timestamp), (0, 0));
    assert_eq!(d.legs[2].price, 9);
}

#[test]
fn huge_prices_do_not_overflow_the_tolerance_check() {
    let big = i128::MAX / 2;
    let d = decide(NOW, TOL, [r(big, 60), r(big, 60), r(big, 60)], WIN);
    // The check overflows, so the legs cannot be shown to agree: refused, never a wrong price.
    assert_eq!(d.verdict, Verdict::RefusedWide);
    // Large but realistic: a trillion-dollar price at 14 decimals still prices.
    let t = 1_000_000_000_000 * 100_000_000_000_000;
    let d = decide(NOW, TOL, [r(t, 60), r(t + 1, 60), r(t + 2, 60)], WIN);
    assert_eq!(d.verdict, Verdict::Agreed);
    assert_eq!(d.price, t + 1);
}

#[test]
fn median_of_two_odd_values_rounds_down_without_overflow() {
    let m = i128::MAX - 1;
    let d = decide(NOW, 1000, [r(m, 60), r(m - 1, 60), None], WIN);
    // The check itself overflows here, so this only exercises the mean; it must not panic.
    assert!(matches!(d.verdict, Verdict::RefusedWide | Verdict::Agreed));
    let d = decide(
        NOW,
        TOL,
        [r(10_000_000_000_001, 60), r(10_000_000_000_002, 60), None],
        WIN,
    );
    assert_eq!(d.price, 10_000_000_000_001);
}
