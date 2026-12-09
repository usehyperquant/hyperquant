// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title HyptVersion
/// @notice Strict "MAJOR.MINOR.PATCH" parser used by HyptReleaseRegistry. Each part is decimal, 0..4294967295, without
///         leading zeros ("0" itself is fine), and the text has exactly two dots. The packed value orders versions:
///         major << 64 | minor << 32 | patch. One spelling per version, so the text in the event is canonical.
library HyptVersion {
    error BadVersion();

    uint256 internal constant MAX_PART = 0xffffffff;

    function parse(string calldata text) internal pure returns (uint96 packed) {
        bytes calldata b = bytes(text);
        uint256 n = b.length;
        if (n < 5 || n > 32) revert BadVersion();
        uint256 part;
        uint256 parts;
        uint256 digits;
        uint256 acc;
        for (uint256 i; i <= n; ++i) {
            if (i == n || b[i] == 0x2e) {
                if (digits == 0) revert BadVersion();
                acc = (acc << 32) | part;
                ++parts;
                if (parts > 3) revert BadVersion();
                part = 0;
                digits = 0;
                continue;
            }
            uint8 c = uint8(b[i]);
            if (c < 48 || c > 57) revert BadVersion();
            if (digits == 1 && part == 0) revert BadVersion(); // leading zero
            part = part * 10 + (c - 48);
            if (part > MAX_PART) revert BadVersion();
            ++digits;
        }
        if (parts != 3) revert BadVersion();
        packed = uint96(acc);
    }
}
