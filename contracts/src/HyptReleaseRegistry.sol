// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {HyptVersion} from "./HyptVersion.sol";

/// @title HyptReleaseRegistry
/// @notice Public record of software releases signed with SLH-DSA-SHA2-128s (NIST FIPS 205).
///
/// What this contract does:
///  - binds a package name to the account that controls it and to the hash of its current SLH-DSA public key;
///  - keeps the version order of each package (strictly increasing MAJOR.MINOR.PATCH) and the time of each release;
///  - stores the sha256 of every released file and emits the 7,856-byte signature in the event log;
///  - lets the controller yank a release (permanent, with a public reason), rotate the signing key and hand the package over.
///
/// What it does NOT do: it never checks the SLH-DSA signature. That check runs in the browser and in the `hypt` CLI, which
/// rebuild the signed message from the event data below and verify it against the public key recorded here. An entry in this
/// registry therefore means "the controller account published this", and the signature check means "the holder of the
/// registered SLH-DSA key signed this exact file". Both are shown separately to the user.
///
/// No owner, no admin, no fee, no upgrade path, no funds.
contract HyptReleaseRegistry {
    /// @notice SLH-DSA-SHA2-128s public key length in bytes.
    uint256 public constant PUBLIC_KEY_BYTES = 32;
    /// @notice SLH-DSA-SHA2-128s signature length in bytes.
    uint256 public constant SIGNATURE_BYTES = 7856;
    uint256 public constant MIN_NAME_BYTES = 2;
    uint256 public constant MAX_NAME_BYTES = 40;
    uint256 public constant MAX_REASON_BYTES = 280;

    struct Package {
        address controller;
        uint32 keyCount;
        uint32 releaseCount;
        uint32 yankedCount;
        address pendingController;
        uint40 registeredAt;
        uint96 latestVersion; // packed MAJOR.MINOR.PATCH of the newest release, 0 before the first one
        bytes32 currentKeyHash; // keccak256 of the current 32-byte SLH-DSA public key
    }

    struct Key {
        bytes32 keyHash;
        uint40 addedAt;
        bool endorsed; // the rotation carried a 7,856-byte endorsement by the previous key (checked off-chain)
    }

    struct Release {
        bytes32 digest; // sha256 of the released file
        uint96 version;
        uint32 keyIndex; // index of the key the release was signed with
        uint40 publishedAt;
        uint40 yankedAt; // 0 while the release stands
    }

    mapping(bytes32 nameHash => Package) private _packages;
    mapping(bytes32 nameHash => string) private _names;
    mapping(bytes32 nameHash => mapping(uint256 index => Key)) private _keys;
    mapping(bytes32 nameHash => mapping(bytes32 keyHash => bool)) private _keyUsed;
    mapping(bytes32 nameHash => mapping(uint256 index => Release)) private _releases;
    mapping(bytes32 nameHash => mapping(uint96 version => uint256 indexPlusOne)) private _releaseByVersion;
    bytes32[] private _packageList;

    event PackageRegistered(bytes32 indexed nameHash, string name, address indexed controller, bytes32 keyHash, bytes publicKey);
    event KeyRotated(bytes32 indexed nameHash, uint32 indexed keyIndex, bytes32 keyHash, bytes publicKey, bytes endorsement);
    event ReleasePublished(
        bytes32 indexed nameHash,
        bytes32 indexed digest,
        uint96 indexed version,
        uint32 releaseIndex,
        uint32 keyIndex,
        string versionText,
        bytes signature
    );
    event ReleaseYanked(bytes32 indexed nameHash, uint96 indexed version, uint32 releaseIndex, string reason);
    event ControlTransferStarted(bytes32 indexed nameHash, address indexed from, address indexed to);
    event ControlTransferred(bytes32 indexed nameHash, address indexed from, address indexed to);

    error BadName();
    error NameTaken();
    error UnknownPackage();
    error NotController();
    error NotPendingController();
    error BadPublicKey();
    error KeyAlreadyUsed();
    error BadSignatureLength();
    error BadEndorsementLength();
    error ZeroDigest();
    error VersionNotIncreasing(uint96 latest, uint96 given);
    error UnknownRelease();
    error AlreadyYanked();
    error ReasonTooLong();
    error BadTransfer();

    // ------------------------------------------------------------------ writes

    /// @notice Claims `name` for the caller and records the first SLH-DSA public key. First come, first served.
    function registerPackage(string calldata name, bytes calldata publicKey) external returns (bytes32 nameHash) {
        if (!validName(name)) revert BadName();
        if (publicKey.length != PUBLIC_KEY_BYTES) revert BadPublicKey();
        nameHash = keccak256(bytes(name));
        Package storage p = _packages[nameHash];
        if (p.controller != address(0)) revert NameTaken();
        bytes32 keyHash = keccak256(publicKey);
        p.controller = msg.sender;
        p.keyCount = 1;
        p.registeredAt = uint40(block.timestamp);
        p.currentKeyHash = keyHash;
        _keys[nameHash][0] = Key({keyHash: keyHash, addedAt: uint40(block.timestamp), endorsed: false});
        _keyUsed[nameHash][keyHash] = true;
        _names[nameHash] = name;
        _packageList.push(nameHash);
        emit PackageRegistered(nameHash, name, msg.sender, keyHash, publicKey);
    }

    /// @notice Records a release. `digest` is the sha256 of the file, `signature` the SLH-DSA signature over the canonical
    ///         release message (see releaseMessage), made with the package's current key. Versions must strictly increase.
    function publish(string calldata name, string calldata versionText, bytes32 digest, bytes calldata signature)
        external
        returns (uint32 releaseIndex)
    {
        bytes32 nameHash = keccak256(bytes(name));
        Package storage p = _controlled(nameHash);
        if (digest == bytes32(0)) revert ZeroDigest();
        if (signature.length != SIGNATURE_BYTES) revert BadSignatureLength();
        uint96 version = HyptVersion.parse(versionText);
        if (version <= p.latestVersion) revert VersionNotIncreasing(p.latestVersion, version);
        releaseIndex = p.releaseCount;
        uint32 keyIndex = p.keyCount - 1;
        _releases[nameHash][releaseIndex] =
            Release({digest: digest, version: version, keyIndex: keyIndex, publishedAt: uint40(block.timestamp), yankedAt: 0});
        _releaseByVersion[nameHash][version] = uint256(releaseIndex) + 1;
        p.releaseCount = releaseIndex + 1;
        p.latestVersion = version;
        emit ReleasePublished(nameHash, digest, version, releaseIndex, keyIndex, versionText, signature);
    }

    /// @notice Marks a release as withdrawn. Permanent: a yanked version can never be restored or published again.
    function yank(string calldata name, string calldata versionText, string calldata reason) external {
        bytes32 nameHash = keccak256(bytes(name));
        Package storage p = _controlled(nameHash);
        if (bytes(reason).length > MAX_REASON_BYTES) revert ReasonTooLong();
        uint96 version = HyptVersion.parse(versionText);
        uint256 ip1 = _releaseByVersion[nameHash][version];
        if (ip1 == 0) revert UnknownRelease();
        Release storage r = _releases[nameHash][ip1 - 1];
        if (r.yankedAt != 0) revert AlreadyYanked();
        r.yankedAt = uint40(block.timestamp);
        p.yankedCount += 1;
        emit ReleaseYanked(nameHash, version, uint32(ip1 - 1), reason);
    }

    /// @notice Replaces the signing key. Releases published before keep pointing at the key they were signed with.
    ///         `endorsement` is empty, or the previous key's 7,856-byte signature over rotationMessage(...); the contract
    ///         only checks its length and stores whether it was given — the browser and CLI verify it.
    ///         A key that this package used before can never come back (a leaked key stays retired).
    function rotateKey(string calldata name, bytes calldata publicKey, bytes calldata endorsement) external returns (uint32 keyIndex) {
        bytes32 nameHash = keccak256(bytes(name));
        Package storage p = _controlled(nameHash);
        if (publicKey.length != PUBLIC_KEY_BYTES) revert BadPublicKey();
        if (endorsement.length != 0 && endorsement.length != SIGNATURE_BYTES) revert BadEndorsementLength();
        bytes32 keyHash = keccak256(publicKey);
        if (_keyUsed[nameHash][keyHash]) revert KeyAlreadyUsed();
        _keyUsed[nameHash][keyHash] = true;
        keyIndex = p.keyCount;
        _keys[nameHash][keyIndex] = Key({keyHash: keyHash, addedAt: uint40(block.timestamp), endorsed: endorsement.length != 0});
        p.keyCount = keyIndex + 1;
        p.currentKeyHash = keyHash;
        emit KeyRotated(nameHash, keyIndex, keyHash, publicKey, endorsement);
    }

    /// @notice Starts handing the package to `to` (two steps: `to` must accept). address(0) cancels a pending handover.
    function transferPackage(string calldata name, address to) external {
        bytes32 nameHash = keccak256(bytes(name));
        Package storage p = _controlled(nameHash);
        if (to == msg.sender) revert BadTransfer();
        p.pendingController = to;
        emit ControlTransferStarted(nameHash, msg.sender, to);
    }

    /// @notice Completes a handover started by the current controller.
    function acceptPackage(string calldata name) external {
        bytes32 nameHash = keccak256(bytes(name));
        Package storage p = _packages[nameHash];
        if (p.controller == address(0)) revert UnknownPackage();
        if (p.pendingController == address(0) || p.pendingController != msg.sender) revert NotPendingController();
        address from = p.controller;
        p.controller = msg.sender;
        p.pendingController = address(0);
        emit ControlTransferred(nameHash, from, msg.sender);
    }

    // ------------------------------------------------------------------ reads

    function packageCount() external view returns (uint256) {
        return _packageList.length;
    }

    function packageNameAt(uint256 index) external view returns (string memory) {
        return _names[_packageList[index]];
    }

    function getPackage(string calldata name) external view returns (Package memory) {
        return _packages[keccak256(bytes(name))];
    }

    function keyAt(string calldata name, uint256 index) external view returns (Key memory) {
        bytes32 nameHash = keccak256(bytes(name));
        if (index >= _packages[nameHash].keyCount) revert BadPublicKey();
        return _keys[nameHash][index];
    }

    function releaseAt(string calldata name, uint256 index) external view returns (Release memory) {
        bytes32 nameHash = keccak256(bytes(name));
        if (index >= _packages[nameHash].releaseCount) revert UnknownRelease();
        return _releases[nameHash][index];
    }

    /// @notice Release by version text; reverts UnknownRelease when it was never published.
    function releaseOf(string calldata name, string calldata versionText) external view returns (uint32 index, Release memory r) {
        bytes32 nameHash = keccak256(bytes(name));
        uint256 ip1 = _releaseByVersion[nameHash][HyptVersion.parse(versionText)];
        if (ip1 == 0) revert UnknownRelease();
        index = uint32(ip1 - 1);
        r = _releases[nameHash][index];
    }

    /// @notice The exact bytes a maintainer signs for a release (UTF-8, newline separated). The CLI and the site build the
    ///         same string; it binds the chain, this registry, the package, the version and the file hash.
    function releaseMessage(string calldata name, string calldata versionText, bytes32 digest) external view returns (bytes memory) {
        return abi.encodePacked(
            "HYPT-RELEASE-V1\nchain:",
            _dec(block.chainid),
            "\nregistry:",
            _hexAddress(address(this)),
            "\npackage:",
            name,
            "\nversion:",
            versionText,
            "\nsha256:",
            _hex32(digest),
            "\n"
        );
    }

    /// @notice The exact bytes the previous key signs to endorse a rotation.
    function rotationMessage(string calldata name, uint32 fromKeyIndex, bytes32 fromKeyHash, bytes32 toKeyHash)
        external
        view
        returns (bytes memory)
    {
        return abi.encodePacked(
            "HYPT-ROTATE-V1\nchain:",
            _dec(block.chainid),
            "\nregistry:",
            _hexAddress(address(this)),
            "\npackage:",
            name,
            "\nfrom-key:",
            _dec(fromKeyIndex),
            ":",
            _hex32(fromKeyHash),
            "\nto-key:",
            _hex32(toKeyHash),
            "\n"
        );
    }

    /// @notice Lower-case letters, digits and single hyphens; starts with a letter or digit, does not end with a hyphen.
    function validName(string calldata name) public pure returns (bool) {
        bytes calldata b = bytes(name);
        if (b.length < MIN_NAME_BYTES || b.length > MAX_NAME_BYTES) return false;
        for (uint256 i; i < b.length; ++i) {
            bytes1 c = b[i];
            bool alnum = (c >= 0x61 && c <= 0x7a) || (c >= 0x30 && c <= 0x39);
            if (alnum) continue;
            if (c != 0x2d || i == 0 || i == b.length - 1 || b[i - 1] == 0x2d) return false;
        }
        return true;
    }

    /// @notice Packs "MAJOR.MINOR.PATCH" (each 0..4294967295, no leading zeros) into a uint96; reverts on anything else.
    function parseVersion(string calldata versionText) external pure returns (uint96) {
        return HyptVersion.parse(versionText);
    }

    // ------------------------------------------------------------------ internal

    function _controlled(bytes32 nameHash) private view returns (Package storage p) {
        p = _packages[nameHash];
        if (p.controller == address(0)) revert UnknownPackage();
        if (p.controller != msg.sender) revert NotController();
    }

    function _dec(uint256 v) private pure returns (bytes memory out) {
        if (v == 0) return "0";
        uint256 len;
        for (uint256 t = v; t != 0; t /= 10) ++len;
        out = new bytes(len);
        for (; v != 0; v /= 10) out[--len] = bytes1(uint8(48 + (v % 10)));
    }

    bytes16 private constant HEX = "0123456789abcdef";

    function _hex32(bytes32 v) private pure returns (bytes memory out) {
        out = new bytes(64);
        for (uint256 i; i < 32; ++i) {
            out[2 * i] = HEX[uint8(v[i]) >> 4];
            out[2 * i + 1] = HEX[uint8(v[i]) & 0x0f];
        }
    }

    function _hexAddress(address a) private pure returns (bytes memory out) {
        bytes20 v = bytes20(a);
        out = new bytes(42);
        out[0] = "0";
        out[1] = "x";
        for (uint256 i; i < 20; ++i) {
            out[2 + 2 * i] = HEX[uint8(v[i]) >> 4];
            out[3 + 2 * i] = HEX[uint8(v[i]) & 0x0f];
        }
    }
}
