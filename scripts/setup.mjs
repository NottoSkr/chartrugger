// One-time setup after deploying: creates the table and moves it onto MagicBlock.
// Needs the deploy wallet at ~/.config/solana/id.json and OPERATOR set to the server's address.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { rpc, wallet, ix, unb58, SOLANA, TABLE, PROGRAM, VALIDATOR } from '../public/chain.js';
const PROGRAM_DATA = '7GxEerm9GXuAWfbm2rs3FdaXpogrt2ukpkFdnoGmTVNs', SYSTEM = '11111111111111111111111111111111';
const [BUFFER, RECORD, META] = ['Hv9ob8aCD7ykBmrffgvfKnYmEfSs3vqnvag2a5KQ2ovv', '8yxpgoivf2XAPtiZGNNFbSo8EvTEbUN7cc2SUM4d3CCF', '9SNuJfQjZEastgd1uqare62u1DKsVhxknNki8co9dK79'];
const DLP = 'DELeGGvXpWV2fqJUhqcF5ZSYMS4JTLjteaAMARRSaeSh';
const w = await wallet(Uint8Array.from(JSON.parse(readFileSync(homedir() + '/.config/solana/id.json')).slice(0, 32)));
const sol = rpc(SOLANA), R = (key, wr = false) => ({ key, w: wr });
const go = async (name, ixs) => { const s = await sol.send(w, ixs, { preflight: true }).catch((e) => { console.error(name, e.message, JSON.stringify(e.data?.logs)); process.exit(1); }); await sol.confirm(s, 40_000, 2500); console.log(name, s); };
const info = (await sol.call('getAccountInfo', [TABLE, { encoding: 'base64', commitment: 'confirmed' }])).value;
if (!info) await go('initialize', [ix('initialize', [{ key: w.key, signer: true, w: true }, R(TABLE, true), R(PROGRAM), R(PROGRAM_DATA), R(SYSTEM)], unb58(process.env.OPERATOR))]);
if (info?.owner === DLP) console.log('already on MagicBlock');
else await go('delegate', [ix('delegate_table', [{ key: w.key, signer: true, w: true }, R(BUFFER, true), R(RECORD, true), R(META, true), R(TABLE, true), R(PROGRAM), R(PROGRAM_DATA), R(PROGRAM), R(DLP), R(SYSTEM), R(VALIDATOR)])]);
