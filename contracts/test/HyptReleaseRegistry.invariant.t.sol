// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {HyptReleaseRegistry} from "../src/HyptReleaseRegistry.sol";

/// Random actors register, publish, yank, rotate and hand over packages. The handler mirrors what each package should look
/// like; the invariants compare the mirror with the contract after every call sequence.
contract HyptHandler is Test {
    HyptReleaseRegistry public reg;
    string[3] public names = ["alpha", "beta-2", "gamma"];
    address[3] public actors;

    // mirror
    mapping(uint256 => address) public controller;
    mapping(uint256 => uint256) public releases;
    mapping(uint256 => uint256) public yanks;
    mapping(uint256 => uint256) public keys;
    mapping(uint256 => uint96) public latest;
    uint256 public seedCounter = 100;

    constructor(HyptReleaseRegistry r) {
        reg = r;
        actors = [makeAddr("a0"), makeAddr("a1"), makeAddr("a2")];
    }

    function _sig() internal pure returns (bytes memory s) {
        s = new bytes(7856);
        s[0] = 0x01;
    }

    function register(uint256 n, uint256 a) external {
        n %= 3;
        a %= 3;
        if (controller[n] != address(0)) return;
        vm.prank(actors[a]);
        reg.registerPackage(names[n], abi.encodePacked(keccak256(abi.encode(n, seedCounter++))));
        controller[n] = actors[a];
        keys[n] = 1;
    }

    function publish(uint256 n, uint256 a, uint32 bump) external {
        n %= 3;
        a %= 3;
        uint96 next = latest[n] + 1 + uint96(bump % 1000);
        string memory t = string.concat(vm.toString(uint256(next >> 64)), ".", vm.toString(uint256((next >> 32) & 0xffffffff)), ".", vm.toString(uint256(next & 0xffffffff)));
        vm.prank(actors[a]);
        try reg.publish(names[n], t, keccak256(abi.encode(n, next)), _sig()) {
            require(actors[a] == controller[n], "non-controller published");
            releases[n] += 1;
            latest[n] = next;
        } catch {}
    }

    function yank(uint256 n, uint256 a, uint256 idx) external {
        n %= 3;
        a %= 3;
        if (releases[n] == 0) return;
        HyptReleaseRegistry.Release memory r = reg.releaseAt(names[n], idx % releases[n]);
        uint96 v = r.version;
        string memory t = string.concat(vm.toString(uint256(v >> 64)), ".", vm.toString(uint256((v >> 32) & 0xffffffff)), ".", vm.toString(uint256(v & 0xffffffff)));
        vm.prank(actors[a]);
        try reg.yank(names[n], t, "invariant run") {
            require(actors[a] == controller[n], "non-controller yanked");
            require(r.yankedAt == 0, "yanked twice");
            yanks[n] += 1;
        } catch {}
    }

    function rotate(uint256 n, uint256 a) external {
        n %= 3;
        a %= 3;
        vm.prank(actors[a]);
        try reg.rotateKey(names[n], abi.encodePacked(keccak256(abi.encode("rot", n, seedCounter++))), "") {
            require(actors[a] == controller[n], "non-controller rotated");
            keys[n] += 1;
        } catch {}
    }

    function handOver(uint256 n, uint256 a, uint256 b) external {
        n %= 3;
        a %= 3;
        b %= 3;
        vm.prank(actors[a]);
        try reg.transferPackage(names[n], actors[b]) {
            require(actors[a] == controller[n], "non-controller started a handover");
        } catch {
            return;
        }
        vm.prank(actors[b]);
        reg.acceptPackage(names[n]);
        controller[n] = actors[b];
    }

    function warp(uint32 s) external {
        vm.warp(block.timestamp + (s % 3 days));
    }
}

contract HyptReleaseRegistryInvariant is Test {
    HyptReleaseRegistry internal reg;
    HyptHandler internal h;

    function setUp() public {
        reg = new HyptReleaseRegistry();
        h = new HyptHandler(reg);
        targetContract(address(h));
    }

    function invariant_mirrorMatchesContract() public view {
        uint256 registered;
        for (uint256 n; n < 3; ++n) {
            HyptReleaseRegistry.Package memory p = reg.getPackage(h.names(n));
            assertEq(p.controller, h.controller(n));
            assertEq(p.releaseCount, h.releases(n));
            assertEq(p.yankedCount, h.yanks(n));
            assertEq(p.keyCount, h.keys(n));
            assertEq(p.latestVersion, h.latest(n));
            assertLe(p.yankedCount, p.releaseCount);
            if (p.controller != address(0)) ++registered;
        }
        assertEq(reg.packageCount(), registered);
    }

    function invariant_versionsStrictlyIncreaseAndKeysValid() public view {
        for (uint256 n; n < 3; ++n) {
            string memory name = h.names(n);
            HyptReleaseRegistry.Package memory p = reg.getPackage(name);
            uint96 prev;
            uint32 prevKey;
            for (uint256 i; i < p.releaseCount; ++i) {
                HyptReleaseRegistry.Release memory r = reg.releaseAt(name, i);
                assertGt(r.version, prev);
                assertLt(r.keyIndex, p.keyCount);
                assertGe(r.keyIndex, prevKey);
                prev = r.version;
                prevKey = r.keyIndex;
            }
            if (p.keyCount > 0) assertEq(reg.keyAt(name, p.keyCount - 1).keyHash, p.currentKeyHash);
        }
    }
}
