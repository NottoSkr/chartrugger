//! The part of the chart that must be exact: when the rug gets pulled.
//! Whole numbers only, and it matches `rugAt` in public/engine.js.
use solana_sha256_hasher::hashv;

/// How much rug risk is left with this many people in, in percent.
/// 5% less for each extra person, down to 55% at 10 people.
pub fn risk_left(crowd: u32) -> u64 {
    100 - 5 * (crowd.clamp(1, 10) - 1) as u64
}
/// Longest a round can last.
pub fn max_ticks(crowd: u32) -> u32 {
    (48_000 / risk_left(crowd)) as u32
}
/// Price where everyone gets sold automatically: 100x per person, up to 1,000x.
pub fn moon_price(crowd: u32) -> u32 {
    10_000 * crowd.clamp(1, 10)
}

/// Chance of a rug on tick `i`, out of 100,000.
pub fn rug_chance(i: u32, crowd: u32) -> u64 {
    match i {
        0 | 1 => 3000,
        2..=20 => 6 * risk_left(crowd),
        21..=35 => (6 + i - 20) as u64 * risk_left(crowd),
        _ => 22 * risk_left(crowd),
    }
}

/// The round key as text: hex(sha256(server key + MagicBlock randomness)).
pub fn round_key(server_key: &[u8; 32], vrf: &[u8; 32]) -> [u8; 64] {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let h = hashv(&[server_key, vrf]).to_bytes();
    let mut out = [0u8; 64];
    for (n, b) in h.iter().enumerate() {
        out[n * 2] = HEX[(b >> 4) as usize];
        out[n * 2 + 1] = HEX[(b & 15) as usize];
    }
    out
}

pub fn rug_at(key: &[u8; 64], i: u32, crowd: u32) -> bool {
    let mut buf = [0u8; 10];
    let (mut n, mut p) = (i, buf.len());
    loop {
        p -= 1;
        buf[p] = b'0' + (n % 10) as u8;
        n /= 10;
        if n == 0 {
            break;
        }
    }
    let h = hashv(&[key, b":", &buf[p..]]).to_bytes();
    let w = u32::from_be_bytes([h[0], h[1], h[2], h[3]]) as u64;
    (2 * w + 1) * 100_000 < 2 * rug_chance(i, crowd) * (1u64 << 32)
}

/// First tick in 1..=end where the rug is pulled, if any.
pub fn first_rug(key: &[u8; 64], end: u32, crowd: u32) -> Option<u32> {
    (1..=end).find(|i| rug_at(key, *i, crowd))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn matches_javascript() {
        for s in 0..200u8 {
            let k = round_key(&[s; 32], &[9u8; 32]);
            let crowd = s as u32 % 14;
            println!("RUG {} {} {}", s, crowd, first_rug(&k, max_ticks(crowd), crowd).unwrap_or(0));
        }
    }
}
