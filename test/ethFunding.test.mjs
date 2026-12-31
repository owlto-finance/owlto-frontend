import test from "node:test";
import assert from "node:assert/strict";
import { reactive } from "vue";
import { useEthFunding } from "../src/views/bridge/useEthFunding.js";

const quote = {
  from_chainid: 8453,
  to_chainid: 1,
  token_name: "ETH",
  token_decimal: 18,
  from_token_address: "0x0000000000000000000000000000000000000000",
  from_balance: "99999999999999999",
};

function setup() {
  const selection = reactive({
    wallet: "first-wallet",
    testnet: false,
    chainId: 8453,
    destination: 1,
    token: "ETH",
    amount: "0.1",
  });
  return { selection, ...useEthFunding(() => ({ ...selection })) };
}

test("a one-wei shortfall offers only public, source-specific links", () => {
  const { beginFundingCheck, ethFunding } = setup();
  beginFundingCheck()(quote);
  assert.deepEqual(ethFunding.value, {
    name: "Base",
    swap: "https://www.bitpont.com/swap/base/usdc/eth/",
    bridge: "https://www.bitpont.com/bridge/solana/usdc/base/eth/",
    bnbBridge: "https://www.bitpont.com/bridge/evm-56/usdc/base/eth/",
  });
});

test("do not offer funding for enough ETH, invalid balances, tokens or routes", () => {
  for (const change of [
    { from_balance: "100000000000000000" },
    { from_balance: "-1" },
    { from_balance: undefined },
    { from_chainid: 1 },
    { to_chainid: 10 },
    { token_decimal: 6 },
    { token_name: "USDC" },
    { from_token_address: "0x4200000000000000000000000000000000000006" },
  ]) {
    const { beginFundingCheck, ethFunding } = setup();
    beginFundingCheck()({ ...quote, ...change });
    assert.equal(ethFunding.value, undefined);
  }
});

test("malformed route fields cannot match by numeric coercion or interrupt a fee check", () => {
  const { beginFundingCheck, ethFunding } = setup();
  for (const change of [
    { from_chainid: [8453] },
    { to_chainid: true },
    { token_decimal: [18] },
    { to_chainid: { toString: null } },
  ]) {
    beginFundingCheck()({ ...quote, ...change });
    assert.equal(ethFunding.value, undefined);
  }
  beginFundingCheck()(null);
  assert.equal(ethFunding.value, undefined);
});

test("an uncertain wei balance cannot prompt funding", () => {
  for (const from_balance of [
    ["0"],
    { toString: null },
    Number.MAX_SAFE_INTEGER + 1,
    "1e-500000000",
  ]) {
    const { beginFundingCheck, ethFunding } = setup();
    beginFundingCheck()({ ...quote, from_balance });
    assert.equal(ethFunding.value, undefined);
  }
});

test("decimal route IDs and exact balances still distinguish a one-wei shortfall", () => {
  const { beginFundingCheck, ethFunding } = setup();
  const route = { ...quote, from_chainid: "8453", to_chainid: "1", token_decimal: "18" };
  for (const from_balance of [0, Number.MAX_SAFE_INTEGER, "0x0", quote.from_balance]) {
    beginFundingCheck()({ ...route, from_balance });
    assert.equal(ethFunding.value?.name, "Base");
  }
  beginFundingCheck()({ ...route, from_balance: "100000000000000000" });
  assert.equal(ethFunding.value, undefined);
});

test("clear options if the user changes the selection or disconnects", () => {
  for (const change of [
    { wallet: "second-wallet" }, { wallet: null }, { testnet: true },
    { amount: "1" }, { token: "USDC" }, { chainId: 10 }, { destination: 10 },
  ]) {
    const { selection, beginFundingCheck, ethFunding } = setup();
    beginFundingCheck()(quote);
    assert.ok(ethFunding.value);
    Object.assign(selection, change);
    assert.equal(ethFunding.value, undefined);
  }
});

test("reject testnets, unsupported sources and disconnected wallets", () => {
  for (const change of [{ testnet: true }, { chainId: 84532 }, { wallet: null }]) {
    const { selection, beginFundingCheck, ethFunding } = setup();
    Object.assign(selection, change);
    beginFundingCheck()({ ...quote, from_chainid: selection.chainId });
    assert.equal(ethFunding.value, undefined);
  }
});

test("a late response cannot replace a newer balance or follow a wallet switch", () => {
  const { selection, beginFundingCheck, ethFunding } = setup();
  const late = beginFundingCheck();
  beginFundingCheck()({ ...quote, from_balance: "200000000000000000" });
  late(quote);
  assert.equal(ethFunding.value, undefined);
  const previous = beginFundingCheck();
  selection.wallet = "second-wallet";
  previous(quote);
  assert.equal(ethFunding.value, undefined);
});
