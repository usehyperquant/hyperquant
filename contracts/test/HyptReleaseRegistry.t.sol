// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {HyptBase} from "./HyptBase.sol";
import {HyptReleaseRegistry} from "../src/HyptReleaseRegistry.sol";
import {HyptVersion} from "../src/HyptVersion.sol";

contract HyptReleaseRegistryTest is HyptBase {
    event ReleasePublished(
        bytes32 indexed nameHash,
        bytes32 indexed digest,
        uint96 indexed version,
        uint32 releaseIndex,
        uint32 keyIndex,
        string versionText,
        bytes signature
    );

    // ------------------------------------------------------------- register

    function test_register_recordsControllerAndKey() public {
        vm.prank(alice);
        bytes32 nh = reg.registerPackage("hypt", pk(1));
        assertEq(nh, keccak256("hypt"));
        HyptReleaseRegistry.Package memory p = reg.getPackage("hypt");
        assertEq(p.controller, alice);
        assertEq(p.keyCount, 1);
        assertEq(p.currentKeyHash, keccak256(pk(1)));
        assertEq(reg.packageCount(), 1);
        assertEq(reg.packageNameAt(0), "hypt");
        HyptReleaseRegistry.Key memory k = reg.keyAt("hypt", 0);
        assertEq(k.keyHash, keccak256(pk(1)));
        assertFalse(k.endorsed);
    }

    function test_register_nameTaken() public {
        registerAs(alice, "hypt");
        vm.prank(eve);
        vm.expectRevert(HyptReleaseRegistry.NameTaken.selector);
        reg.registerPackage("hypt", pk(9));
    }

    function test_register_badNames() public {
        string[10] memory bad = ["", "a", "Hypt", "-hypt", "hypt-", "hy--pt", "hy_pt", "hy pt", "hypt.cli", "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"];
        for (uint256 i; i < bad.length; ++i) {
            vm.expectRevert(HyptReleaseRegistry.BadName.selector);
            reg.registerPackage(bad[i], pk(1));
        }
        assertTrue(reg.validName("ab"));
        assertTrue(reg.validName("hypt-cli-2"));
        assertTrue(reg.validName("0x"));
    }

    function test_register_badKeyLength() public {
        vm.expectRevert(HyptReleaseRegistry.BadPublicKey.selector);
        reg.registerPackage("hypt", new bytes(31));
        vm.expectRevert(HyptReleaseRegistry.BadPublicKey.selector);
        reg.registerPackage("hypt", new bytes(64));
    }

    // ------------------------------------------------------------- publish

    function test_publish_storesAndEmits() public {
        registerAs(alice, "hypt");
        bytes memory s = sig(1);
        vm.expectEmit(true, true, true, true);
        emit ReleasePublished(keccak256("hypt"), digest(1), uint96(1) << 32, 0, 0, "0.1.0", s);
        vm.prank(alice);
        uint32 idx = reg.publish("hypt", "0.1.0", digest(1), s);
        assertEq(idx, 0);
        HyptReleaseRegistry.Release memory r = reg.releaseAt("hypt", 0);
        assertEq(r.digest, digest(1));
        assertEq(r.version, uint96(1) << 32);
        assertEq(r.publishedAt, block.timestamp);
        assertEq(r.yankedAt, 0);
        (uint32 i2, HyptReleaseRegistry.Release memory r2) = reg.releaseOf("hypt", "0.1.0");
        assertEq(i2, 0);
        assertEq(r2.digest, digest(1));
        assertEq(reg.getPackage("hypt").latestVersion, uint96(1) << 32);
    }

    function test_publish_onlyController() public {
        registerAs(alice, "hypt");
        vm.prank(eve);
        vm.expectRevert(HyptReleaseRegistry.NotController.selector);
        reg.publish("hypt", "0.1.0", digest(1), sig(1));
    }

    function test_publish_unknownPackage() public {
        vm.prank(alice);
        vm.expectRevert(HyptReleaseRegistry.UnknownPackage.selector);
        reg.publish("nope", "0.1.0", digest(1), sig(1));
    }

    function test_publish_sameVersionTwiceRefused() public {
        registerAs(alice, "hypt");
        vm.startPrank(alice);
        reg.publish("hypt", "0.1.0", digest(1), sig(1));
        vm.expectRevert(abi.encodeWithSelector(HyptReleaseRegistry.VersionNotIncreasing.selector, uint96(1) << 32, uint96(1) << 32));
        reg.publish("hypt", "0.1.0", digest(2), sig(2));
        vm.stopPrank();
    }

    function test_publish_lowerVersionRefused() public {
        registerAs(alice, "hypt");
        vm.startPrank(alice);
        reg.publish("hypt", "1.0.0", digest(1), sig(1));
        vm.expectRevert();
        reg.publish("hypt", "0.9.9", digest(2), sig(2));
        reg.publish("hypt", "1.0.1", digest(2), sig(2));
        reg.publish("hypt", "1.1.0", digest(3), sig(3));
        reg.publish("hypt", "2.0.0", digest(4), sig(4));
        vm.stopPrank();
        assertEq(reg.getPackage("hypt").releaseCount, 4);
    }

    function test_publish_badSignatureLength() public {
        registerAs(alice, "hypt");
        vm.startPrank(alice);
        vm.expectRevert(HyptReleaseRegistry.BadSignatureLength.selector);
        reg.publish("hypt", "0.1.0", digest(1), new bytes(7855));
        vm.expectRevert(HyptReleaseRegistry.BadSignatureLength.selector);
        reg.publish("hypt", "0.1.0", digest(1), new bytes(0));
        vm.stopPrank();
    }

    function test_publish_zeroDigest() public {
        registerAs(alice, "hypt");
        vm.prank(alice);
        vm.expectRevert(HyptReleaseRegistry.ZeroDigest.selector);
        reg.publish("hypt", "0.1.0", bytes32(0), sig(1));
    }

    function test_publish_badVersionTexts() public {
        registerAs(alice, "hypt");
        string[12] memory bad = ["1.2", "1.2.3.4", "01.2.3", "1.02.3", "1.2.03", "1..3", ".1.2", "1.2.", "v1.2.3", "1.2.3-rc1", "4294967296.0.0", " 1.2.3"];
        vm.startPrank(alice);
        for (uint256 i; i < bad.length; ++i) {
            vm.expectRevert(HyptVersion.BadVersion.selector);
            reg.publish("hypt", bad[i], digest(1), sig(1));
        }
        reg.publish("hypt", "4294967295.4294967295.4294967295", digest(1), sig(1));
        vm.stopPrank();
    }

    // ------------------------------------------------------------- yank

    function test_yank_marksAndIsPermanent() public {
        registerAs(alice, "hypt");
        vm.startPrank(alice);
        reg.publish("hypt", "0.1.0", digest(1), sig(1));
        reg.publish("hypt", "0.2.0", digest(2), sig(2));
        vm.warp(block.timestamp + 100);
        reg.yank("hypt", "0.2.0", "test release withdrawn");
        vm.expectRevert(HyptReleaseRegistry.AlreadyYanked.selector);
        reg.yank("hypt", "0.2.0", "again");
        // a yanked version cannot be published again, and the next version must be higher
        vm.expectRevert();
        reg.publish("hypt", "0.2.0", digest(3), sig(3));
        reg.publish("hypt", "0.2.1", digest(3), sig(3));
        vm.stopPrank();
        HyptReleaseRegistry.Release memory r = reg.releaseAt("hypt", 1);
        assertEq(r.yankedAt, block.timestamp);
        assertEq(reg.getPackage("hypt").yankedCount, 1);
        assertEq(reg.releaseAt("hypt", 0).yankedAt, 0);
    }

    function test_yank_onlyController() public {
        registerAs(alice, "hypt");
        vm.prank(alice);
        reg.publish("hypt", "0.1.0", digest(1), sig(1));
        vm.prank(eve);
        vm.expectRevert(HyptReleaseRegistry.NotController.selector);
        reg.yank("hypt", "0.1.0", "x");
    }

    function test_yank_unknownAndLongReason() public {
        registerAs(alice, "hypt");
        vm.startPrank(alice);
        reg.publish("hypt", "0.1.0", digest(1), sig(1));
        vm.expectRevert(HyptReleaseRegistry.UnknownRelease.selector);
        reg.yank("hypt", "0.1.1", "x");
        vm.expectRevert(HyptReleaseRegistry.ReasonTooLong.selector);
        reg.yank("hypt", "0.1.0", string(new bytes(281)));
        reg.yank("hypt", "0.1.0", string(new bytes(280)));
        vm.stopPrank();
    }

    // ------------------------------------------------------------- rotate

    function test_rotate_newReleasesUseNewKey_oldKeepOld() public {
        registerAs(alice, "hypt");
        vm.startPrank(alice);
        reg.publish("hypt", "0.1.0", digest(1), sig(1));
        uint32 ki = reg.rotateKey("hypt", pk(2), sig(99));
        reg.publish("hypt", "0.2.0", digest(2), sig(2));
        vm.stopPrank();
        assertEq(ki, 1);
        assertEq(reg.releaseAt("hypt", 0).keyIndex, 0);
        assertEq(reg.releaseAt("hypt", 1).keyIndex, 1);
        assertTrue(reg.keyAt("hypt", 1).endorsed);
        assertEq(reg.getPackage("hypt").currentKeyHash, keccak256(pk(2)));
    }

    function test_rotate_withoutEndorsement() public {
        registerAs(alice, "hypt");
        vm.prank(alice);
        reg.rotateKey("hypt", pk(2), "");
        assertFalse(reg.keyAt("hypt", 1).endorsed);
    }

    function test_rotate_leakedKeyCannotReturn() public {
        registerAs(alice, "hypt");
        vm.startPrank(alice);
        reg.rotateKey("hypt", pk(2), "");
        vm.expectRevert(HyptReleaseRegistry.KeyAlreadyUsed.selector);
        reg.rotateKey("hypt", pk(1), "");
        vm.expectRevert(HyptReleaseRegistry.KeyAlreadyUsed.selector);
        reg.rotateKey("hypt", pk(2), "");
        vm.stopPrank();
    }

    function test_rotate_hostile() public {
        registerAs(alice, "hypt");
        vm.prank(eve);
        vm.expectRevert(HyptReleaseRegistry.NotController.selector);
        reg.rotateKey("hypt", pk(66), "");
        vm.startPrank(alice);
        vm.expectRevert(HyptReleaseRegistry.BadEndorsementLength.selector);
        reg.rotateKey("hypt", pk(2), new bytes(100));
        vm.expectRevert(HyptReleaseRegistry.BadPublicKey.selector);
        reg.rotateKey("hypt", new bytes(33), "");
        vm.stopPrank();
        vm.expectRevert(HyptReleaseRegistry.BadPublicKey.selector);
        reg.keyAt("hypt", 1);
    }

    // ------------------------------------------------------------- transfer

    function test_transfer_twoStep() public {
        registerAs(alice, "hypt");
        vm.prank(alice);
        reg.transferPackage("hypt", bob);
        // eve cannot accept, alice still controls until bob accepts
        vm.prank(eve);
        vm.expectRevert(HyptReleaseRegistry.NotPendingController.selector);
        reg.acceptPackage("hypt");
        vm.prank(alice);
        reg.publish("hypt", "0.1.0", digest(1), sig(1));
        vm.prank(bob);
        reg.acceptPackage("hypt");
        assertEq(reg.getPackage("hypt").controller, bob);
        assertEq(reg.getPackage("hypt").pendingController, address(0));
        // the old controller lost every right
        vm.startPrank(alice);
        vm.expectRevert(HyptReleaseRegistry.NotController.selector);
        reg.publish("hypt", "0.2.0", digest(2), sig(2));
        vm.expectRevert(HyptReleaseRegistry.NotController.selector);
        reg.yank("hypt", "0.1.0", "x");
        vm.expectRevert(HyptReleaseRegistry.NotController.selector);
        reg.rotateKey("hypt", pk(5), "");
        vm.expectRevert(HyptReleaseRegistry.NotController.selector);
        reg.transferPackage("hypt", alice);
        vm.stopPrank();
        // bob cannot accept twice
        vm.prank(bob);
        vm.expectRevert(HyptReleaseRegistry.NotPendingController.selector);
        reg.acceptPackage("hypt");
    }

    function test_transfer_cancelAndSelf() public {
        registerAs(alice, "hypt");
        vm.startPrank(alice);
        vm.expectRevert(HyptReleaseRegistry.BadTransfer.selector);
        reg.transferPackage("hypt", alice);
        reg.transferPackage("hypt", bob);
        reg.transferPackage("hypt", address(0));
        vm.stopPrank();
        vm.prank(bob);
        vm.expectRevert(HyptReleaseRegistry.NotPendingController.selector);
        reg.acceptPackage("hypt");
        vm.prank(address(0));
        vm.expectRevert(HyptReleaseRegistry.NotPendingController.selector);
        reg.acceptPackage("hypt");
    }

    function test_accept_unknown() public {
        vm.expectRevert(HyptReleaseRegistry.UnknownPackage.selector);
        reg.acceptPackage("nope");
    }

    // ------------------------------------------------------------- messages

    /// The JS side (src/lib/hypt/message.ts, cli/hypt.mjs) builds the same bytes; src/lib/hypt/message.test.ts pins the
    /// same expected text for the same address and chain.
    function test_releaseMessage_fixedAddress() public {
        address at = 0x00000000000000000000000000000000000AbC12;
        vm.etch(at, address(reg).code);
        bytes memory m = HyptReleaseRegistry(at).releaseMessage("hypt", "0.1.0", bytes32(uint256(0xabcdef)));
        assertEq(
            string(m),
            "HYPT-RELEASE-V1\nchain:99901\nregistry:0x00000000000000000000000000000000000abc12\npackage:hypt\nversion:0.1.0\nsha256:0000000000000000000000000000000000000000000000000000000000abcdef\n"
        );
        bytes memory r = HyptReleaseRegistry(at).rotationMessage("hypt", 0, bytes32(uint256(1)), bytes32(uint256(2)));
        assertEq(
            string(r),
            "HYPT-ROTATE-V1\nchain:99901\nregistry:0x00000000000000000000000000000000000abc12\npackage:hypt\nfrom-key:0:0000000000000000000000000000000000000000000000000000000000000001\nto-key:0000000000000000000000000000000000000000000000000000000000000002\n"
        );
    }

    // ------------------------------------------------------------- fuzz

    function testFuzz_versionRoundTrip(uint32 a, uint32 b, uint32 c) public view {
        string memory t = string.concat(vm.toString(uint256(a)), ".", vm.toString(uint256(b)), ".", vm.toString(uint256(c)));
        assertEq(reg.parseVersion(t), (uint96(a) << 64) | (uint96(b) << 32) | uint96(c));
    }

    function testFuzz_versionOrderMatchesPacked(uint32 a1, uint32 b1, uint32 c1, uint32 a2, uint32 b2, uint32 c2) public {
        registerAs(alice, "hypt");
        string memory t1 = string.concat(vm.toString(uint256(a1)), ".", vm.toString(uint256(b1)), ".", vm.toString(uint256(c1)));
        string memory t2 = string.concat(vm.toString(uint256(a2)), ".", vm.toString(uint256(b2)), ".", vm.toString(uint256(c2)));
        vm.assume(!(a1 == 0 && b1 == 0 && c1 == 0));
        vm.startPrank(alice);
        reg.publish("hypt", t1, digest(1), sig(1));
        bool higher = a2 > a1 || (a2 == a1 && (b2 > b1 || (b2 == b1 && c2 > c1)));
        if (!higher) vm.expectRevert();
        reg.publish("hypt", t2, digest(2), sig(2));
        vm.stopPrank();
    }

    function testFuzz_randomBytesNeverParseWrong(bytes calldata raw) public view {
        vm.assume(raw.length <= 40);
        try reg.parseVersion(string(raw)) returns (uint96 v) {
            // whatever parsed must print back to the same text
            uint256 a = uint256(v >> 64);
            uint256 b = uint256((v >> 32) & 0xffffffff);
            uint256 c = uint256(v & 0xffffffff);
            assertEq(string(raw), string.concat(vm.toString(a), ".", vm.toString(b), ".", vm.toString(c)));
        } catch {}
    }

    function testFuzz_onlyControllerWrites(address caller) public {
        vm.assume(caller != alice);
        registerAs(alice, "hypt");
        vm.startPrank(caller);
        vm.expectRevert(HyptReleaseRegistry.NotController.selector);
        reg.publish("hypt", "0.1.0", digest(1), sig(1));
        vm.expectRevert(HyptReleaseRegistry.NotController.selector);
        reg.rotateKey("hypt", pk(3), "");
        vm.expectRevert(HyptReleaseRegistry.NotController.selector);
        reg.transferPackage("hypt", caller);
        vm.stopPrank();
    }

    function testFuzz_nameRule(bytes calldata raw) public view {
        vm.assume(raw.length <= 48);
        bool ok = raw.length >= 2 && raw.length <= 40;
        for (uint256 i; ok && i < raw.length; ++i) {
            bytes1 ch = raw[i];
            bool alnum = (ch >= "a" && ch <= "z") || (ch >= "0" && ch <= "9");
            if (!alnum && !(ch == "-" && i > 0 && i < raw.length - 1 && raw[i - 1] != "-")) ok = false;
        }
        assertEq(reg.validName(string(raw)), ok);
    }

    // ------------------------------------------------------------- bytecode

    /// Elysium is treated as Paris: walk the runtime and creation opcodes (skipping PUSH data) and refuse PUSH0, MCOPY,
    /// TLOAD and TSTORE.
    function test_bytecode_isParis() public view {
        _noNewOpcodes(address(reg).code);
        _noNewOpcodes(type(HyptReleaseRegistry).creationCode);
    }

    function _noNewOpcodes(bytes memory code) internal pure {
        for (uint256 i; i < code.length; ++i) {
            uint8 op = uint8(code[i]);
            require(op != 0x5f && op != 0x5e && op != 0x5c && op != 0x5d, "post-Paris opcode");
            if (op >= 0x60 && op <= 0x7f) i += op - 0x5f;
        }
    }
}
