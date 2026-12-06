import { HardhatUserConfig } from 'hardhat/config';
import '@nomicfoundation/hardhat-toolbox';
import * as dotenv from 'dotenv';
import { resolve } from 'node:path';

// O .env vive na raiz do repositório (um só para todos os pacotes).
dotenv.config({ path: resolve(__dirname, '..', '.env') });

const RPC = process.env.SEPOLIA_RPC_URL || 'https://sepolia.gateway.tenderly.co';
const SEND = process.env.SEND_RPC_URL || 'https://ethereum-sepolia-rpc.publicnode.com';

const config: HardhatUserConfig = {
  solidity: {
    version: '0.8.28',
    settings: { evmVersion: 'cancun', optimizer: { enabled: true, runs: 200 } },
  },
  networks: {
    hardhat: process.env.FORK ? { forking: { url: RPC }, chainId: 11155111 } : {},
    sepolia: {
      url: SEND,
      chainId: 11155111,
      accounts: process.env.OWNER_PK ? [process.env.OWNER_PK] : [],
    },
  },
};

export default config;
