//! Trivet's aggregation rule for the browser. `aggregate.rs` is the contract's own file, included
//! unchanged, so the Lab runs exactly the rule the deployed contract runs on scenario inputs.
//!
//! Interface: the page writes the inputs into the buffer at `buf()`, calls `run()`, and reads the
//! decision back from the same buffer. All values little-endian.
//!
//! Input (offset: field):
//!   0: now u64 · 8: tolerance_bps u32 · 12: then, for each network (Reflector, RedStone, Chainlink),
//!   41 bytes: present u8, price i128, timestamp u64, window u64 (at 12, 53, 94). Total 135.
//! Output:
//!   0: verdict u8 (0 Agreed, 1 RefusedWide, 2 RefusedStale) · 1: price i128 · 17: timestamp u64 ·
//!   25: then 25 bytes per leg: status u8 (0 Agrees, 1 Overruled, 2 Stale, 3 Silent, 4 Alone),
//!   price i128, timestamp u64. Total 100.
#![cfg_attr(target_family = "wasm", no_std)]

#[cfg(target_family = "wasm")]
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}

#[path = "../../trivet/src/aggregate.rs"]
pub mod aggregate;

/// The contract's `Reading`, as `aggregate.rs` imports it (`crate::normalize::Reading`).
pub mod normalize {
    #[derive(Clone, Copy, Debug, Eq, PartialEq)]
    pub struct Reading {
        pub price: i128,
        pub timestamp: u64,
    }
}

use aggregate::{decide, LegStatus, Verdict};
use normalize::Reading;

const IN_LEN: usize = 135;
const LEG_IN: usize = 41;
static mut BUF: [u8; IN_LEN] = [0; IN_LEN];

fn u64_at(b: &[u8], o: usize) -> u64 {
    u64::from_le_bytes(b[o..o + 8].try_into().unwrap())
}
fn i128_at(b: &[u8], o: usize) -> i128 {
    i128::from_le_bytes(b[o..o + 16].try_into().unwrap())
}

/// The input and output buffer.
#[no_mangle]
pub extern "C" fn buf() -> *mut u8 {
    core::ptr::addr_of_mut!(BUF) as *mut u8
}

/// Runs the rule on the inputs in the buffer and writes the decision over them.
#[no_mangle]
pub extern "C" fn run() {
    // SAFETY: single-threaded wasm; the page only touches the buffer between calls.
    let b = unsafe { &mut *core::ptr::addr_of_mut!(BUF) };
    let out = evaluate(b);
    b[..out.len()].copy_from_slice(&out);
}

/// The rule on one encoded input, returning the encoded decision (also used by the tests).
pub fn evaluate(b: &[u8]) -> [u8; 100] {
    let now = u64_at(b, 0);
    let tol = u32::from_le_bytes(b[8..12].try_into().unwrap());
    let mut readings = [None; 3];
    let mut windows = [0u64; 3];
    for (i, (r, w)) in readings.iter_mut().zip(windows.iter_mut()).enumerate() {
        let o = 12 + i * LEG_IN;
        if b[o] != 0 {
            *r = Some(Reading {
                price: i128_at(b, o + 1),
                timestamp: u64_at(b, o + 17),
            });
        }
        *w = u64_at(b, o + 25);
    }
    let d = decide(now, tol, readings, windows);

    let mut out = [0u8; 100];
    out[0] = match d.verdict {
        Verdict::Agreed => 0,
        Verdict::RefusedWide => 1,
        Verdict::RefusedStale => 2,
    };
    out[1..17].copy_from_slice(&d.price.to_le_bytes());
    out[17..25].copy_from_slice(&d.timestamp.to_le_bytes());
    for (i, leg) in d.legs.iter().enumerate() {
        let o = 25 + i * 25;
        out[o] = match leg.status {
            LegStatus::Agrees => 0,
            LegStatus::Overruled => 1,
            LegStatus::Stale => 2,
            LegStatus::Silent => 3,
            LegStatus::Alone => 4,
        };
        out[o + 1..o + 17].copy_from_slice(&leg.price.to_le_bytes());
        out[o + 17..o + 25].copy_from_slice(&leg.timestamp.to_le_bytes());
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    struct In {
        present: bool,
        price: i128,
        ts: u64,
        window: u64,
    }

    fn encode(now: u64, tol: u32, legs: [In; 3]) -> [u8; IN_LEN] {
        let mut b = [0u8; IN_LEN];
        b[0..8].copy_from_slice(&now.to_le_bytes());
        b[8..12].copy_from_slice(&tol.to_le_bytes());
        for (i, l) in legs.iter().enumerate() {
            let o = 12 + i * LEG_IN;
            b[o] = l.present as u8;
            b[o + 1..o + 17].copy_from_slice(&l.price.to_le_bytes());
            b[o + 17..o + 25].copy_from_slice(&l.ts.to_le_bytes());
            b[o + 25..o + 33].copy_from_slice(&l.window.to_le_bytes());
        }
        b
    }

    fn leg(price: i128, ts: u64, window: u64) -> In {
        In {
            present: true,
            price,
            ts,
            window,
        }
    }

    /// The encoded result equals calling the contract's `decide` directly, on every path.
    #[test]
    fn matches_decide_on_every_verdict() {
        const NOW: u64 = 1_000_000;
        const P: i128 = 12_000_000_000_000;
        let cases: [[In; 3]; 5] = [
            [
                leg(P, NOW - 60, 900),
                leg(P + 10_000_000_000, NOW - 60, 900),
                leg(P, NOW - 60, 900),
            ],
            [
                leg(P * 100, NOW - 60, 900),
                leg(P, NOW - 60, 900),
                leg(P, NOW - 60, 900),
            ],
            [
                leg(P * 100, NOW - 60, 900),
                leg(P, NOW - 60, 900),
                leg(P, NOW - 5_000, 600),
            ],
            [
                leg(P, NOW - 60, 900),
                In {
                    present: false,
                    price: 0,
                    ts: 0,
                    window: 900,
                },
                leg(P, NOW - 5_000, 600),
            ],
            [
                leg(i128::MAX / 2, NOW, 900),
                leg(i128::MAX / 2, NOW, 900),
                leg(1, NOW, 900),
            ],
        ];
        for legs in cases {
            let readings = legs.each_ref().map(|l| {
                l.present.then_some(Reading {
                    price: l.price,
                    timestamp: l.ts,
                })
            });
            let windows = legs.each_ref().map(|l| l.window);
            let want = decide(NOW, 50, readings, windows);
            let out = evaluate(&encode(NOW, 50, legs));
            let verdict = match want.verdict {
                Verdict::Agreed => 0,
                Verdict::RefusedWide => 1,
                Verdict::RefusedStale => 2,
            };
            assert_eq!(out[0], verdict);
            assert_eq!(
                i128::from_le_bytes(out[1..17].try_into().unwrap()),
                want.price
            );
            assert_eq!(
                u64::from_le_bytes(out[17..25].try_into().unwrap()),
                want.timestamp
            );
            for (i, l) in want.legs.iter().enumerate() {
                let o = 25 + i * 25;
                assert_eq!(
                    i128::from_le_bytes(out[o + 1..o + 17].try_into().unwrap()),
                    l.price
                );
            }
        }
    }

    #[test]
    fn verdicts_of_the_lab_presets() {
        const NOW: u64 = 1_000_000;
        const P: i128 = 12_000_000_000_000;
        let jump = P * 10_094 / 100;
        // One network 100.94x, the other two fresh: overruled, priced.
        assert_eq!(
            evaluate(&encode(
                NOW,
                50,
                [
                    leg(jump, NOW, 900),
                    leg(P, NOW, 18_000),
                    leg(P, NOW, 21_600)
                ]
            ))[0],
            0
        );
        // One network out (stale), one jumps: two fresh readings disagree, refused wide.
        assert_eq!(
            evaluate(&encode(
                NOW,
                50,
                [
                    leg(jump, NOW, 900),
                    leg(P, NOW, 18_000),
                    leg(P, NOW - 43_200, 21_600)
                ]
            ))[0],
            1
        );
        // Two stale: refused stale.
        assert_eq!(
            evaluate(&encode(
                NOW,
                50,
                [
                    leg(P, NOW, 900),
                    leg(P, NOW - 28_800, 18_000),
                    leg(P, NOW - 43_200, 21_600)
                ]
            ))[0],
            2
        );
    }
}
