//! The part of the chart that must be exact: when the rug gets pulled.
//! Whole numbers only, and it matches `rugAt` in public/engine.js.
use solana_sha256_hasher::hashv;

pub const MAX_TICKS: u32 = 480;

/// Chance of a rug on tick `i`, in thousandths.
pub fn rug_chance(i: u32) -> u64 {
    match i {
        0 | 1 => 30,
        2..=20 => 6,
        21..=35 => (6 + i - 20) as u64,
        _ => 22,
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

pub fn rug_at(key: &[u8; 64], i: u32) -> bool {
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
    (2 * w + 1) * 1000 < 2 * rug_chance(i) * (1u64 << 32)
}

/// First tick in 1..=end where the rug is pulled, if any.
pub fn first_rug(key: &[u8; 64], end: u32) -> Option<u32> {
    (1..=end).find(|i| rug_at(key, *i))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn matches_javascript() {
        // Printed by test/engine.test.js from the same inputs.
        let key = round_key(&[7u8; 32], &[9u8; 32]);
        println!("{} {:?}", core::str::from_utf8(&key).unwrap(), first_rug(&key, MAX_TICKS));
        for s in 0..200u8 {
            let k = round_key(&[s; 32], &[9u8; 32]);
            println!("RUG {} {}", s, first_rug(&k, MAX_TICKS).unwrap_or(0));
        }
    }
}
