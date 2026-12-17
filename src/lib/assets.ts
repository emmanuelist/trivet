import type { AssetCode } from "./trivet-types";

/** The assets Trivet prices on testnet, by their URL slug (/level/[asset]). */
export const ASSETS: Record<string, { code: AssetCode; name: string; priced: string }> = {
  xlm: { code: "XLM", name: "Stellar lumens", priced: "Native XLM, the collateral in this project's testnet Blend pools." },
  btc: { code: "BTC", name: "Bitcoin", priced: "Test BTC issued for this project's pools, priced with each network's BTC/USD feed." },
  eth: { code: "ETH", name: "Ether", priced: "Test ETH issued for this project's pools, priced with each network's ETH/USD feed." },
  usdc: { code: "USDC", name: "USD Coin", priced: "Test USDC issued for this project's pools, priced with each network's USDC/USD feed." },
};
