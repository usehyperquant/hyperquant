// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {HyptBase} from "./HyptBase.sol";
import {HyptReleaseRegistry} from "../src/HyptReleaseRegistry.sol";

/// Runs against an Elysium fork:
///   forge test --match-contract Fork --fork-url https://rpc.elysium.kinetiq.xyz -vv
/// Proves the build deploys and runs on the chain's own EVM rules (Paris build) and prints the gas of each write with a
/// full-size 7,856-byte signature. These are fork numbers; the site only shows gas from real Elysium receipts.
contract HyptReleaseRegistryForkTest is HyptBase {
    function setUp() public override {
        // keep the fork's chain id (99901) and deploy on the forked state
        reg = new HyptReleaseRegistry();
    }

    function test_fork_chainAndFlow() public {
        if (block.chainid != 99901) {
            emit log("not on an Elysium fork, skipped");
            return;
        }
        assertGt(block.number, 1_000_000);
        assertGt(address(reg).code.length, 0);

        // arguments are built before each measurement so only the registry call is counted
        bytes memory k1 = pk(1);
        bytes memory k2 = pk(2);
        bytes memory s1 = sig(1);
        bytes memory s2 = sig(2);
        bytes memory s7 = sig(7);
        bytes32 d1 = digest(1);
        bytes32 d2 = digest(2);
        uint256 g = gasleft();
        vm.prank(alice);
        reg.registerPackage("hypt", k1);
        emit log_named_uint("registerPackage gas (execution)", g - gasleft());

        vm.startPrank(alice);
        g = gasleft();
        reg.publish("hypt", "0.1.0", d1, s1);
        emit log_named_uint("publish first release gas (execution, calldata not included)", g - gasleft());
        g = gasleft();
        reg.publish("hypt", "0.1.1", d2, s2);
        emit log_named_uint("publish next release gas (execution)", g - gasleft());
        g = gasleft();
        reg.yank("hypt", "0.1.1", "withdrawn: test of the yank path");
        emit log_named_uint("yank gas (execution)", g - gasleft());
        g = gasleft();
        reg.rotateKey("hypt", k2, s7);
        emit log_named_uint("rotateKey with endorsement gas (execution)", g - gasleft());
        vm.stopPrank();

        bytes memory m = reg.releaseMessage("hypt", "0.1.0", digest(1));
        assertGt(m.length, 100);
        assertEq(reg.getPackage("hypt").releaseCount, 2);
    }
}
