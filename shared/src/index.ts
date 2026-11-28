export * from "./merkle";
export * from "./templates";
export * from "./summary";

import constantsJson from "../constants.json";
import deploymentsJson from "../deployments.json";
import delegationRegistryAbi from "../abi/DelegationRegistry.json";

export const constants = constantsJson;
export const deployments = deploymentsJson;
export const abi = delegationRegistryAbi;
