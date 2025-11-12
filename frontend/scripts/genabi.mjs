import { execSync } from "child_process";
import * as fs from "fs";
import * as path from "path";

const CONTRACT_NAME = "EncryptedVoting";

// <root>/backend
const rel = "../backend";

// <root>/frontend/abi
const outdir = path.resolve("./abi");

if (!fs.existsSync(outdir)) {
  fs.mkdirSync(outdir);
}

const dir = path.resolve(rel);
const dirname = path.basename(dir);

const line =
  "\n===================================================================\n";

if (!fs.existsSync(dir)) {
  console.error(
    `${line}Unable to locate ${rel}. Expecting <root>/${dirname}${line}`
  );
  process.exit(1);
}

if (!fs.existsSync(outdir)) {
  console.error(`${line}Unable to locate ${outdir}.${line}`);
  process.exit(1);
}

const deploymentsDir = path.join(dir, "deployments");

// Network name to chainId and chainName mapping
// Based on network configuration in backend/hardhat.config.ts
const networkConfig = {
  localhost: { chainId: 31337, chainName: "hardhat" },
  hardhat: { chainId: 31337, chainName: "hardhat" },
  anvil: { chainId: 31337, chainName: "anvil" },
  sepolia: { chainId: 11155111, chainName: "sepolia" },
};

function readDeployment(chainName, contractName) {
  const chainDeploymentDir = path.join(deploymentsDir, chainName);

  if (!fs.existsSync(chainDeploymentDir)) {
    return null;
  }

  const contractJsonPath = path.join(chainDeploymentDir, `${contractName}.json`);
  if (!fs.existsSync(contractJsonPath)) {
    return null;
  }

  const jsonString = fs.readFileSync(contractJsonPath, "utf-8");
  const obj = JSON.parse(jsonString);

  return obj;
}

// Automatically scan all deployments
console.log("🔍 Scanning deployment directories...\n");

const deployments = [];
let firstABI = null;

// Check if deployments directory exists
if (!fs.existsSync(deploymentsDir)) {
  console.error(
    `${line}Unable to locate deployment directory '${deploymentsDir}'.\n\nPlease deploy contracts first:\n1. Go to '${dirname}' directory\n2. Run 'npx hardhat deploy --network <network-name>'${line}`
  );
  process.exit(1);
}

// Read all deployment directories
const deploymentDirs = fs.readdirSync(deploymentsDir, { withFileTypes: true })
  .filter(dirent => dirent.isDirectory())
  .map(dirent => dirent.name);

if (deploymentDirs.length === 0) {
  console.error(
    `${line}No deployment directories found.\n\nPlease deploy contracts first:\n1. Go to '${dirname}' directory\n2. Run 'npx hardhat deploy --network <network-name>'${line}`
  );
  process.exit(1);
}

// Process each deployment directory
for (const chainName of deploymentDirs) {
  const config = networkConfig[chainName];
  
  if (!config) {
    console.log(`⚠️  Skipping unknown network: ${chainName} (chainId not found in config)`);
    continue;
  }

  const deployment = readDeployment(chainName, CONTRACT_NAME);
  
  if (!deployment) {
    console.log(`⚠️  Skipping ${chainName} (chainId: ${config.chainId}) - deployment file not found`);
    continue;
  }

  // Save first deployment's ABI for consistency verification
  if (!firstABI) {
    firstABI = deployment.abi;
  } else {
    // Verify ABI consistency
    if (JSON.stringify(firstABI) !== JSON.stringify(deployment.abi)) {
      console.error(
        `${line}Warning: ${chainName} ABI differs from other deployments. All networks should use the same contract version.${line}`
      );
      process.exit(1);
    }
  }

  deployments.push({
    chainName,
    chainId: config.chainId,
    displayName: config.chainName,
    address: deployment.address,
    abi: deployment.abi,
  });

  console.log(`✓ Found ${chainName} deployment: ${deployment.address} (chainId: ${config.chainId})`);
}

if (deployments.length === 0) {
  console.error(
    `${line}No valid deployments found.\n\nPlease deploy contracts first:\n1. Go to '${dirname}' directory\n2. Run 'npx hardhat deploy --network <network-name>'${line}`
  );
  process.exit(1);
}

console.log(`\n✅ Found ${deployments.length} deployment(s)\n`);

// Use first deployment's ABI (all deployments should use the same ABI)
const referenceABI = deployments[0].abi;

// Generate TypeScript code
const tsCode = `
/*
  This file is auto-generated.
  Command: 'npm run genabi'
*/
export const ${CONTRACT_NAME}ABI = ${JSON.stringify({ abi: referenceABI }, null, 2)} as const;
\n`;

// Generate address mapping (only include found deployments)
const addressEntries = deployments
  .map(dep => `  "${dep.chainId}": { address: "${dep.address}", chainId: ${dep.chainId}, chainName: "${dep.displayName}" }`)
  .join(",\n");

const tsAddresses = `
/*
  This file is auto-generated.
  Command: 'npm run genabi'
*/
export const ${CONTRACT_NAME}Addresses = { 
${addressEntries}
};
`;

console.log(`📝 Generating files:`);
console.log(`   ${path.join(outdir, `${CONTRACT_NAME}ABI.ts`)}`);
console.log(`   ${path.join(outdir, `${CONTRACT_NAME}Addresses.ts`)}\n`);

fs.writeFileSync(path.join(outdir, `${CONTRACT_NAME}ABI.ts`), tsCode, "utf-8");
fs.writeFileSync(
  path.join(outdir, `${CONTRACT_NAME}Addresses.ts`),
  tsAddresses,
  "utf-8"
);

console.log("✅ Done!");

