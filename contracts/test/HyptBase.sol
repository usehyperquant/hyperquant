// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {HyptReleaseRegistry} from "../src/HyptReleaseRegistry.sol";

/// Shared helpers. Signatures here are filler bytes of the right length: the registry never checks SLH-DSA (the browser and
/// the CLI do), so the contract tests only need the size rule. Real SLH-DSA signatures are exercised in the npm tests and E2E.
abstract contract HyptBase is Test {
    HyptReleaseRegistry internal reg;
    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");
    address internal eve = makeAddr("eve");

    function setUp() public virtual {
        vm.chainId(99901);
        reg = new HyptReleaseRegistry();
    }

    function pk(uint256 seed) internal pure returns (bytes memory out) {
        out = abi.encodePacked(keccak256(abi.encode("pk", seed)));
    }

    function sig(uint256 seed) internal pure returns (bytes memory out) {
        out = new bytes(7856);
        bytes32 h = keccak256(abi.encode("sig", seed));
        for (uint256 i; i < 7856; i += 32) {
            h = keccak256(abi.encode(h));
            uint256 end = i + 32 > 7856 ? 7856 : i + 32;
            for (uint256 j = i; j < end; ++j) out[j] = h[j - i];
        }
    }

    function digest(uint256 seed) internal pure returns (bytes32) {
        // keccak, not the sha256 precompile: a precompile call would consume vm.prank / vm.expectRevert
        return keccak256(abi.encode("file", seed));
    }

    function registerAs(address who, string memory name) internal {
        vm.prank(who);
        reg.registerPackage(name, pk(1));
    }
}
