import { computed, shallowRef } from "vue";
import BigNumber from "bignumber.js";

const nativeAddress = "0x0000000000000000000000000000000000000000";
const networks = new Map([
  [1, "Ethereum"],
  [8453, "Base"],
  [42161, "Arbitrum"],
  [10, "Optimism"],
]);

// Accept decimal strings as well as numbers. Number(true) would match Ethereum.
function matchesInteger(value, expected) {
  return value === expected || value === String(expected);
}

function isExactWei(value) {
  // A rounded JSON number cannot establish a one-wei shortfall.
  if (typeof value === "number") return Number.isSafeInteger(value) && value >= 0;
  return typeof value === "string" && /^(?:[0-9]+|0x[0-9a-f]+)$/i.test(value);
}

function fundingOptions(source, quote) {
  const name = networks.get(source.chainId);
  if (!name || !source.wallet || source.testnet || source.token !== "ETH") return;
  if (
    !quote ||
    !Number.isSafeInteger(source.destination) ||
    !matchesInteger(quote.from_chainid, source.chainId) ||
    !matchesInteger(quote.to_chainid, source.destination) ||
    quote.token_name !== "ETH" ||
    quote.from_token_address !== nativeAddress ||
    !matchesInteger(quote.token_decimal, 18) ||
    !isExactWei(quote.from_balance)
  ) return;

  // A shortage caused only by the fee reserve does not imply a token shortfall.
  const balance = new BigNumber(quote.from_balance);
  const amount = new BigNumber(source.amount).shiftedBy(18);
  if (!balance.isInteger() || balance.isNegative() || !amount.isInteger() || !amount.gt(balance)) return;

  const network = name.toLowerCase();
  return {
    name,
    swap: `https://www.bitpont.com/swap/${network}/usdc/eth/`,
    bridge: `https://www.bitpont.com/bridge/solana/usdc/${network}/eth/`,
    bnbBridge: `https://www.bitpont.com/bridge/evm-56/usdc/${network}/eth/`,
  };
}

export function useEthFunding(readSelection) {
  const selection = computed(readSelection);
  const result = shallowRef(null);
  let latest = 0;

  // The balance comes from the existing fee request. Keep its selection and
  // request identity local so an older response cannot prompt another wallet.
  function beginFundingCheck() {
    const id = ++latest;
    const source = selection.value;
    result.value = null;
    return (quote) => {
      if (id !== latest || source !== selection.value) return;
      result.value = { source, options: fundingOptions(source, quote) };
    };
  }

  const ethFunding = computed(() =>
    result.value?.source === selection.value ? result.value.options : undefined
  );
  return { ethFunding, beginFundingCheck };
}
