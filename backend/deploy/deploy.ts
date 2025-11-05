import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  const { deployer } = await hre.getNamedAccounts();
  const { deploy } = hre.deployments;

  // Deploy with zero address for token contract (simple voting without token weights)
  // To use weighted voting, deploy an ERC20 token first and pass its address
  const tokenContract = "0x0000000000000000000000000000000000000000";

  const deployedEncryptedVoting = await deploy("EncryptedVoting", {
    from: deployer,
    args: [tokenContract],
    log: true,
  });

  console.log(`EncryptedVoting contract: `, deployedEncryptedVoting.address);
};
export default func;
func.id = "deploy_encryptedVoting"; // id required to prevent reexecution
func.tags = ["EncryptedVoting"];

