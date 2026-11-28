// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {MerkleProof} from "@openzeppelin/contracts/utils/cryptography/MerkleProof.sol";

/**
 * @title DelegationRegistry
 * @notice Revocable, scoped, auditable authority-delegation registry.
 * @dev Non-financial registry: limits are plain integers compared by the contract;
 *      no tokens or native currency move through this contract. Personal details
 *      remain off-chain (encrypted) with only cryptographic hashes stored on-chain.
 */
contract DelegationRegistry is AccessControl, Pausable, EIP712 {
    // -------------------------------------------------------------------------
    // Roles & Constants
    // -------------------------------------------------------------------------

    bytes32 public constant SCOPE_ADMIN_ROLE = keccak256("SCOPE_ADMIN_ROLE");
    bytes32 public constant VERIFIER_ROLE = keccak256("VERIFIER_ROLE");
    bytes32 public constant WITNESS_ROLE = keccak256("WITNESS_ROLE");

    uint256 public constant MAX_CHAIN_DEPTH = 3;
    uint256 public constant MAX_SCOPES_PER_OWNER = 20;

    bytes32 public constant DELEGATION_PARAMS_TYPEHASH =
        keccak256(
            "DelegationParams(address delegate,bytes32 scopeId,uint256 parentId,uint64 validFrom,uint64 validUntil,uint32 maxUses,uint256 limitPerUse,uint256 totalLimit,bytes32 detailsHash,bool canSubDelegate,bytes32 allowlistRoot,address coSigner,address triggerOracle,uint64 periodSeconds,uint256 periodLimit,uint8 allowedDaysMask,uint16 startMinute,uint16 endMinute,int16 utcOffsetMinutes)"
        );

    bytes32 public constant CREATE_DELEGATION_TYPEHASH =
        keccak256(
            "CreateDelegation(DelegationParams params,address grantor,uint256 nonce,uint256 deadline)DelegationParams(address delegate,bytes32 scopeId,uint256 parentId,uint64 validFrom,uint64 validUntil,uint32 maxUses,uint256 limitPerUse,uint256 totalLimit,bytes32 detailsHash,bool canSubDelegate,bytes32 allowlistRoot,address coSigner,address triggerOracle,uint64 periodSeconds,uint256 periodLimit,uint8 allowedDaysMask,uint16 startMinute,uint16 endMinute,int16 utcOffsetMinutes)"
        );

    bytes32 public constant REVOKE_DELEGATION_TYPEHASH =
        keccak256("RevokeDelegation(uint256 id,uint256 nonce,uint256 deadline)");

    uint256 public maxDuration = 365 days;

    // -------------------------------------------------------------------------
    // Enums & Structs
    // -------------------------------------------------------------------------

    enum Status {
        NONE,
        PENDING_APPROVAL,
        PENDING_TRIGGER,
        ACTIVE,
        NOT_STARTED,
        EXPIRED,
        REVOKED,
        CONSUMED
    }

    enum ReasonCode {
        OK,
        NOT_FOUND,
        REVOKED,
        EXPIRED,
        NOT_YET_VALID,
        PENDING_APPROVAL,
        TRIGGER_NOT_FIRED,
        WRONG_DELEGATE,
        WRONG_SCOPE,
        OVER_LIMIT,
        OVER_TOTAL_LIMIT,
        OVER_PERIOD_LIMIT,
        CONSUMED,
        OUTSIDE_TIME_WINDOW,
        NOT_IN_ALLOWLIST,
        PARENT_INVALID,
        PAUSED
    }

    struct Scope {
        address owner;
        string name;
        bool requiresLimit;
        bool oneTimeUse;
        bool allowSubDelegation;
        bool active;
    }

    struct Delegation {
        address grantor;
        address delegate;
        bytes32 scopeId;
        uint256 parentId;
        uint64 createdAt;
        uint64 validFrom;
        uint64 validUntil;
        uint32 maxUses;
        uint32 usesCount;
        uint256 limitPerUse;
        uint256 totalLimit;
        uint256 usedTotal;
        bytes32 detailsHash;
        bool canSubDelegate;
        bool revoked;
        bool coSignerApproved;
        bool triggerFired;
    }

    struct Rules {
        bytes32 allowlistRoot;
        address coSigner;
        address triggerOracle;
        uint64 periodSeconds;
        uint256 periodLimit;
        uint64 periodStart;
        uint256 usedInPeriod;
        uint8 allowedDaysMask;
        uint16 startMinute;
        uint16 endMinute;
        int16 utcOffsetMinutes;
    }

    struct DelegationParams {
        address delegate;
        bytes32 scopeId;
        uint256 parentId;
        uint64 validFrom;
        uint64 validUntil;
        uint32 maxUses;
        uint256 limitPerUse;
        uint256 totalLimit;
        bytes32 detailsHash;
        bool canSubDelegate;
        bytes32 allowlistRoot;
        address coSigner;
        address triggerOracle;
        uint64 periodSeconds;
        uint256 periodLimit;
        uint8 allowedDaysMask;
        uint16 startMinute;
        uint16 endMinute;
        int16 utcOffsetMinutes;
    }

    // -------------------------------------------------------------------------
    // Storage
    // -------------------------------------------------------------------------

    uint256 private _delegationCounter;

    mapping(bytes32 => Scope) private _scopes;
    bytes32[] private _scopeIds;
    mapping(address => uint256) public scopeCountByOwner;
    mapping(address => bool) public verifiedOrg;

    mapping(uint256 => Delegation) public delegations;
    mapping(uint256 => Rules) public rules;

    mapping(address => uint256[]) private _grantorDelegations;
    mapping(address => uint256[]) private _delegateDelegations;

    mapping(address => uint256) public nonces;

    mapping(address => address) public guardianOf;
    mapping(address => address[]) private _wardsOf;
    mapping(address => mapping(address => uint256)) private _wardIndexPlusOne;

    mapping(uint256 => uint256) public witnessCount;

    // -------------------------------------------------------------------------
    // Events
    // -------------------------------------------------------------------------

    event ScopeRegistered(
        bytes32 indexed scopeId,
        address indexed owner,
        string name,
        bool requiresLimit,
        bool oneTimeUse,
        bool allowSubDelegation
    );
    event ScopeActiveChanged(bytes32 indexed scopeId, bool active);
    event VerifiedOrgChanged(address indexed org, bool verified);
    event Created(
        uint256 indexed id,
        address indexed grantor,
        address indexed delegate,
        bytes32 scopeId,
        uint256 parentId
    );
    event Approved(uint256 indexed id, address indexed coSigner);
    event TriggerFired(uint256 indexed id, address indexed triggerOracle);
    event Revoked(uint256 indexed id, address indexed revoker, uint64 timestamp);
    event Used(
        uint256 indexed id,
        address indexed verifier,
        address indexed delegate,
        uint256 amount,
        bytes32 usageRef,
        uint64 timestamp
    );
    event Denied(
        uint256 indexed id,
        address indexed verifier,
        address indexed delegate,
        ReasonCode reason,
        bytes32 usageRef,
        uint64 timestamp
    );
    event Disputed(
        uint256 indexed id,
        address indexed grantor,
        bytes32 usageRef,
        uint64 timestamp
    );
    event GuardianSet(
        address indexed grantor,
        address indexed oldGuardian,
        address indexed newGuardian
    );
    event WitnessAttested(
        uint256 indexed id,
        address indexed witness,
        bytes32 noteHash
    );
    event MaxDurationUpdated(uint256 oldMaxDuration, uint256 newMaxDuration);

    // -------------------------------------------------------------------------
    // Custom Errors
    // -------------------------------------------------------------------------

    error InvalidScopeName();
    error ScopeRegistrationCapReached();
    error NotScopeOwnerOrAdmin();
    error ScopeAlreadyRegistered(bytes32 scopeId);
    error ScopeNotFound(bytes32 scopeId);
    error ScopeNotActive(bytes32 scopeId);
    error InvalidDelegate();
    error LimitRequired();
    error InvalidValidityWindow();
    error DurationExceedsMax();
    error InvalidCoSigner();
    error InvalidPeriodConfig();
    error InvalidTimeWindow();
    error DelegationNotFound(uint256 id);
    error NotParentDelegate();
    error SubDelegationNotAllowed();
    error ScopeMismatch();
    error MaxChainDepthExceeded();
    error ParentNotValid(uint256 parentId);
    error ChildExceedsParentBounds();
    error ChildExceedsParentLimit();
    error ChildExceedsParentWindow();
    error ChildAllowlistMismatch();
    error SignatureExpired();
    error InvalidSignature();
    error NotCoSigner();
    error AlreadyApproved();
    error NotTriggerOracle();
    error TriggerAlreadyFired();
    error NotAuthorizedToRevoke();
    error AlreadyRevoked(uint256 id);
    error CannotBeOwnGuardian();
    error NotGrantor();
    error DelegationInvalid(uint256 id, ReasonCode reason);
    error InvalidMaxDuration();

    // -------------------------------------------------------------------------
    // Constructor
    // -------------------------------------------------------------------------

    /**
     * @notice Initializes the DelegationRegistry with EIP-712 domain and admin roles.
     */
    constructor() EIP712("DelegationRegistry", "1") {
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _grantRole(SCOPE_ADMIN_ROLE, msg.sender);
    }

    // -------------------------------------------------------------------------
    // Open Scope Registry & Verified Organizations
    // -------------------------------------------------------------------------

    /**
     * @notice Computes deterministic scopeId = keccak256(abi.encode(owner, name)).
     */
    function computeScopeId(
        address owner,
        string calldata name
    ) external pure returns (bytes32) {
        return keccak256(abi.encode(owner, name));
    }

    /**
     * @notice Registers a new industry or action scope owned by msg.sender.
     * @param name 3-48 chars matching [A-Za-z0-9_:-].
     * @param requiresLimit Whether delegations under this scope must set limitPerUse > 0.
     * @param oneTimeUse Whether delegations under this scope are forced to maxUses = 1.
     * @param allowSubDelegation Whether delegations under this scope may permit sub-delegation.
     * @return scopeId Deterministic identifier keccak256(abi.encode(msg.sender, name)).
     */
    function registerScope(
        string calldata name,
        bool requiresLimit,
        bool oneTimeUse,
        bool allowSubDelegation
    ) external whenNotPaused returns (bytes32 scopeId) {
        bytes memory b = bytes(name);
        if (b.length < 3 || b.length > 48) revert InvalidScopeName();
        for (uint256 i = 0; i < b.length; i++) {
            bytes1 c = b[i];
            bool ok = (c >= 0x30 && c <= 0x39) || // 0-9
                (c >= 0x41 && c <= 0x5A) || // A-Z
                (c >= 0x61 && c <= 0x7A) || // a-z
                c == 0x5F || // _
                c == 0x3A || // :
                c == 0x2D;   // -
            if (!ok) revert InvalidScopeName();
        }

        if (scopeCountByOwner[msg.sender] >= MAX_SCOPES_PER_OWNER) {
            revert ScopeRegistrationCapReached();
        }

        scopeId = keccak256(abi.encode(msg.sender, name));
        if (bytes(_scopes[scopeId].name).length != 0) {
            revert ScopeAlreadyRegistered(scopeId);
        }

        scopeCountByOwner[msg.sender] += 1;
        _scopes[scopeId] = Scope({
            owner: msg.sender,
            name: name,
            requiresLimit: requiresLimit,
            oneTimeUse: oneTimeUse,
            allowSubDelegation: allowSubDelegation,
            active: true
        });
        _scopeIds.push(scopeId);

        emit ScopeRegistered(
            scopeId,
            msg.sender,
            name,
            requiresLimit,
            oneTimeUse,
            allowSubDelegation
        );
    }

    /**
     * @notice Activates or deactivates an existing scope (owner, SCOPE_ADMIN_ROLE, or DEFAULT_ADMIN_ROLE).
     * @param scopeId Scope identifier to update.
     * @param active New active status.
     */
    function setScopeActive(bytes32 scopeId, bool active) external {
        Scope storage s = _scopes[scopeId];
        if (bytes(s.name).length == 0) {
            revert ScopeNotFound(scopeId);
        }
        if (
            msg.sender != s.owner &&
            !hasRole(DEFAULT_ADMIN_ROLE, msg.sender) &&
            !hasRole(SCOPE_ADMIN_ROLE, msg.sender)
        ) {
            revert NotScopeOwnerOrAdmin();
        }
        s.active = active;
        emit ScopeActiveChanged(scopeId, active);
    }

    /**
     * @notice Marks or unmarks an organization address as verified by the platform admin.
     */
    function setVerifiedOrg(
        address org,
        bool verified
    ) external onlyRole(DEFAULT_ADMIN_ROLE) {
        verifiedOrg[org] = verified;
        emit VerifiedOrgChanged(org, verified);
    }

    // -------------------------------------------------------------------------
    // Delegation Lifecycle
    // -------------------------------------------------------------------------

    /**
     * @notice Creates a delegation or sub-delegation on behalf of msg.sender.
     * @param p Full creation parameters.
     * @return id Newly assigned delegation ID (starting at 1).
     */
    function createDelegation(
        DelegationParams calldata p
    ) external whenNotPaused returns (uint256 id) {
        return _create(p, msg.sender);
    }

    /**
     * @notice Creates a delegation using an EIP-712 signature from `grantor` (gasless relayer support).
     * @param p Full creation parameters.
     * @param grantor Intended grantor signing the typed data.
     * @param deadline Unix timestamp after which the signature is invalid.
     * @param sig EIP-712 signature produced by `grantor`.
     * @return id Newly assigned delegation ID.
     */
    function createDelegationWithSig(
        DelegationParams calldata p,
        address grantor,
        uint256 deadline,
        bytes calldata sig
    ) external whenNotPaused returns (uint256 id) {
        if (block.timestamp > deadline) revert SignatureExpired();
        uint256 currentNonce = nonces[grantor];
        bytes32 structHash = keccak256(
            abi.encode(
                CREATE_DELEGATION_TYPEHASH,
                _hashParams(p),
                grantor,
                currentNonce,
                deadline
            )
        );
        bytes32 digest = _hashTypedDataV4(structHash);
        address recovered = ECDSA.recover(digest, sig);
        if (recovered == address(0) || recovered != grantor) {
            revert InvalidSignature();
        }
        nonces[grantor] = currentNonce + 1;
        return _create(p, grantor);
    }

    /**
     * @notice Approves a delegation that requires co-signer authorization.
     * @param id Delegation ID.
     */
    function approve(uint256 id) external whenNotPaused {
        Delegation storage d = delegations[id];
        if (d.grantor == address(0)) revert DelegationNotFound(id);
        if (msg.sender != rules[id].coSigner) revert NotCoSigner();
        if (d.coSignerApproved) revert AlreadyApproved();

        d.coSignerApproved = true;
        emit Approved(id, msg.sender);
    }

    /**
     * @notice Fires the activation trigger on a conditional delegation.
     * @param id Delegation ID.
     */
    function fireTrigger(uint256 id) external whenNotPaused {
        Delegation storage d = delegations[id];
        if (d.grantor == address(0)) revert DelegationNotFound(id);
        if (msg.sender != rules[id].triggerOracle) revert NotTriggerOracle();
        if (d.triggerFired) revert TriggerAlreadyFired();

        d.triggerFired = true;
        emit TriggerFired(id, msg.sender);
    }

    /**
     * @notice Revokes a delegation directly by its grantor or the grantor's guardian.
     * @dev Cascade revocation to sub-delegations is lazy (enforced on verify).
     * @param id Delegation ID.
     */
    function revoke(uint256 id) external {
        Delegation storage d = delegations[id];
        if (d.grantor == address(0)) revert DelegationNotFound(id);
        if (msg.sender != d.grantor && msg.sender != guardianOf[d.grantor]) {
            revert NotAuthorizedToRevoke();
        }
        _executeRevoke(id, d, msg.sender);
    }

    /**
     * @notice Revokes a delegation via an EIP-712 signature from grantor or grantor's guardian.
     * @param id Delegation ID.
     * @param deadline Unix timestamp after which the signature is invalid.
     * @param sig EIP-712 signature over RevokeDelegation(id, nonce, deadline).
     */
    function revokeWithSig(
        uint256 id,
        uint256 deadline,
        bytes calldata sig
    ) external {
        if (block.timestamp > deadline) revert SignatureExpired();
        Delegation storage d = delegations[id];
        if (d.grantor == address(0)) revert DelegationNotFound(id);

        address signer = _verifyRevokeSig(id, d.grantor, deadline, sig);
        nonces[signer] += 1;
        _executeRevoke(id, d, signer);
    }

    // -------------------------------------------------------------------------
    // Guardian & Witness Functions
    // -------------------------------------------------------------------------

    /**
     * @notice Sets or clears the emergency guardian for msg.sender.
     * @param guardian New guardian address (address(0) clears the guardian).
     */
    function setGuardian(address guardian) external {
        if (guardian == msg.sender) revert CannotBeOwnGuardian();
        address oldGuardian = guardianOf[msg.sender];

        if (oldGuardian != address(0)) {
            _removeWard(oldGuardian, msg.sender);
        }

        guardianOf[msg.sender] = guardian;

        if (guardian != address(0)) {
            _wardsOf[guardian].push(msg.sender);
            _wardIndexPlusOne[guardian][msg.sender] = _wardsOf[guardian].length;
        }

        emit GuardianSet(msg.sender, oldGuardian, guardian);
    }

    /**
     * @notice Records a notary or consulate witness attestation for a delegation.
     * @param id Delegation ID.
     * @param noteHash Keccak256 hash of the off-chain attestation note/document.
     */
    function attestWitness(
        uint256 id,
        bytes32 noteHash
    ) external onlyRole(WITNESS_ROLE) {
        if (delegations[id].grantor == address(0)) revert DelegationNotFound(id);
        witnessCount[id] += 1;
        emit WitnessAttested(id, msg.sender, noteHash);
    }

    // -------------------------------------------------------------------------
    // Verification, Usage Recording & Audit Events
    // -------------------------------------------------------------------------

    /**
     * @notice Checks whether a delegation is valid for a proposed action without modifying state.
     * @param id Delegation ID.
     * @param delegate Expected delegate address.
     * @param scopeId Expected scope identifier.
     * @param amount Proposed numeric usage amount.
     * @param refHash Keccak256 hash of the action reference (required if allowlistRoot != 0).
     * @param proof Merkle proof against allowlistRoot (empty if allowlistRoot == 0).
     * @return valid True if the action is authorized.
     * @return reason ReasonCode explaining success or the first failing check.
     */
    function verify(
        uint256 id,
        address delegate,
        bytes32 scopeId,
        uint256 amount,
        bytes32 refHash,
        bytes32[] calldata proof
    ) external view returns (bool valid, ReasonCode reason) {
        return _verify(id, delegate, scopeId, amount, refHash, proof);
    }

    /**
     * @notice Verifies and records usage against a delegation and all its ancestors.
     * @dev Reverts with DelegationInvalid(id, reason) if verification fails.
     * @param id Delegation ID.
     * @param delegate Delegate executing the action.
     * @param amount Numeric usage amount to consume.
     * @param refHash Keccak256 hash of the action reference.
     * @param proof Merkle proof against allowlistRoot.
     * @param usageRef Opaque off-chain audit correlation hash.
     */
    function recordUse(
        uint256 id,
        address delegate,
        uint256 amount,
        bytes32 refHash,
        bytes32[] calldata proof,
        bytes32 usageRef
    ) external onlyRole(VERIFIER_ROLE) whenNotPaused {
        Delegation storage d = delegations[id];
        (bool valid, ReasonCode reason) = _verify(
            id,
            delegate,
            d.scopeId,
            amount,
            refHash,
            proof
        );
        if (!valid) {
            revert DelegationInvalid(id, reason);
        }

        uint256 curr = id;
        uint256 steps = 0;
        while (curr != 0 && steps < MAX_CHAIN_DEPTH) {
            Delegation storage node = delegations[curr];
            Rules storage nodeRules = rules[curr];

            node.usesCount += 1;
            node.usedTotal += amount;

            if (nodeRules.periodSeconds > 0) {
                if (
                    nodeRules.periodStart == 0 ||
                    block.timestamp >=
                    uint256(nodeRules.periodStart) + uint256(nodeRules.periodSeconds)
                ) {
                    nodeRules.periodStart = uint64(block.timestamp);
                    nodeRules.usedInPeriod = amount;
                } else {
                    nodeRules.usedInPeriod += amount;
                }
            }

            curr = node.parentId;
            steps += 1;
        }

        emit Used(
            id,
            msg.sender,
            delegate,
            amount,
            usageRef,
            uint64(block.timestamp)
        );
    }

    /**
     * @notice Emits an immutable audit event when a verifier rejects a proposed action.
     * @param id Delegation ID.
     * @param delegate Attempted delegate address.
     * @param reason ReasonCode returned by verification.
     * @param usageRef Opaque off-chain audit correlation hash.
     */
    function logDenied(
        uint256 id,
        address delegate,
        ReasonCode reason,
        bytes32 usageRef
    ) external onlyRole(VERIFIER_ROLE) {
        emit Denied(
            id,
            msg.sender,
            delegate,
            reason,
            usageRef,
            uint64(block.timestamp)
        );
    }

    /**
     * @notice Flags a recorded usage reference as disputed by the delegation's grantor.
     * @param id Delegation ID.
     * @param usageRef Disputed off-chain usage reference hash.
     */
    function flagDispute(uint256 id, bytes32 usageRef) external {
        Delegation storage d = delegations[id];
        if (d.grantor == address(0)) revert DelegationNotFound(id);
        if (msg.sender != d.grantor) revert NotGrantor();
        emit Disputed(id, msg.sender, usageRef, uint64(block.timestamp));
    }

    // -------------------------------------------------------------------------
    // Admin Functions (DEFAULT_ADMIN_ROLE)
    // -------------------------------------------------------------------------

    /**
     * @notice Pauses delegation creation, approvals, triggers, and usage recording.
     */
    function pause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _pause();
    }

    /**
     * @notice Unpauses contract operations.
     */
    function unpause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _unpause();
    }

    /**
     * @notice Updates the maximum allowed duration for newly created delegations.
     * @param newMaxDuration Maximum duration in seconds (> 0).
     */
    function setMaxDuration(
        uint256 newMaxDuration
    ) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (newMaxDuration == 0) revert InvalidMaxDuration();
        uint256 oldMax = maxDuration;
        maxDuration = newMaxDuration;
        emit MaxDurationUpdated(oldMax, newMaxDuration);
    }

    // -------------------------------------------------------------------------
    // View Functions
    // -------------------------------------------------------------------------

    /**
     * @notice Returns the full Delegation struct for `id`.
     */
    function getDelegation(
        uint256 id
    ) external view returns (Delegation memory) {
        return delegations[id];
    }

    /**
     * @notice Returns the full Rules struct for `id`.
     */
    function getRules(uint256 id) external view returns (Rules memory) {
        return rules[id];
    }

    /**
     * @notice Computes the lifecycle Status of delegation `id` based on its own state.
     */
    function getStatus(uint256 id) external view returns (Status) {
        Delegation storage d = delegations[id];
        if (d.grantor == address(0)) return Status.NONE;
        if (d.revoked) return Status.REVOKED;

        Rules storage r = rules[id];
        if (r.coSigner != address(0) && !d.coSignerApproved) {
            return Status.PENDING_APPROVAL;
        }
        if (r.triggerOracle != address(0) && !d.triggerFired) {
            return Status.PENDING_TRIGGER;
        }
        if (block.timestamp < d.validFrom) return Status.NOT_STARTED;
        if (block.timestamp >= d.validUntil) return Status.EXPIRED;
        if (
            (d.maxUses > 0 && d.usesCount >= d.maxUses) ||
            (d.totalLimit > 0 && d.usedTotal >= d.totalLimit)
        ) {
            return Status.CONSUMED;
        }
        return Status.ACTIVE;
    }

    /**
     * @notice Returns the delegation chain from `id` up to its root (leaf-to-root, max length 3).
     */
    function getChain(uint256 id) external view returns (uint256[] memory) {
        if (delegations[id].grantor == address(0)) {
            return new uint256[](0);
        }

        uint256[MAX_CHAIN_DEPTH] memory buf;
        uint256 count = 0;
        uint256 curr = id;
        while (curr != 0 && count < MAX_CHAIN_DEPTH) {
            buf[count] = curr;
            count += 1;
            curr = delegations[curr].parentId;
        }

        uint256[] memory chain = new uint256[](count);
        for (uint256 i = 0; i < count; i++) {
            chain[i] = buf[i];
        }
        return chain;
    }

    /**
     * @notice Returns all delegation IDs created by `grantor`.
     */
    function getDelegationsByGrantor(
        address grantor
    ) external view returns (uint256[] memory) {
        return _grantorDelegations[grantor];
    }

    /**
     * @notice Returns all delegation IDs assigned to `delegate`.
     */
    function getDelegationsByDelegate(
        address delegate
    ) external view returns (uint256[] memory) {
        return _delegateDelegations[delegate];
    }

    /**
     * @notice Returns the Scope definition for `scopeId`.
     */
    function getScope(bytes32 scopeId) external view returns (Scope memory) {
        return _scopes[scopeId];
    }

    /**
     * @notice Returns all registered scope IDs.
     */
    function listScopeIds() external view returns (bytes32[] memory) {
        return _scopeIds;
    }

    /**
     * @notice Returns all grantor addresses currently protected by `guardian`.
     */
    function wardsOf(
        address guardian
    ) external view returns (address[] memory) {
        return _wardsOf[guardian];
    }

    // -------------------------------------------------------------------------
    // Internal Helpers
    // -------------------------------------------------------------------------

    function _create(
        DelegationParams calldata p,
        address grantor
    ) internal returns (uint256 id) {
        if (p.delegate == address(0) || p.delegate == grantor) {
            revert InvalidDelegate();
        }

        Scope storage s = _scopes[p.scopeId];
        if (bytes(s.name).length == 0 || !s.active) {
            revert ScopeNotActive(p.scopeId);
        }
        if (s.requiresLimit && p.limitPerUse == 0) {
            revert LimitRequired();
        }

        uint64 effectiveValidFrom = p.validFrom == 0
            ? uint64(block.timestamp)
            : p.validFrom;
        if (
            p.validUntil <= block.timestamp ||
            p.validUntil <= effectiveValidFrom
        ) {
            revert InvalidValidityWindow();
        }
        if (uint256(p.validUntil - effectiveValidFrom) > maxDuration) {
            revert DurationExceedsMax();
        }

        if (
            p.coSigner != address(0) &&
            (p.coSigner == grantor || p.coSigner == p.delegate)
        ) {
            revert InvalidCoSigner();
        }

        if (
            (p.periodSeconds > 0 && p.periodLimit == 0) ||
            (p.periodSeconds == 0 && p.periodLimit > 0)
        ) {
            revert InvalidPeriodConfig();
        }

        _validateWindowConfig(
            p.allowedDaysMask,
            p.startMinute,
            p.endMinute,
            p.utcOffsetMinutes
        );

        uint32 effectiveMaxUses = s.oneTimeUse ? 1 : p.maxUses;

        if (p.parentId != 0) {
            _validateSubDelegation(
                p,
                grantor,
                s,
                effectiveValidFrom,
                effectiveMaxUses
            );
        }

        id = ++_delegationCounter;

        _storeDelegation(id, p, grantor, effectiveValidFrom, effectiveMaxUses);
        _storeRules(id, p, effectiveValidFrom);

        _grantorDelegations[grantor].push(id);
        _delegateDelegations[p.delegate].push(id);

        emit Created(id, grantor, p.delegate, p.scopeId, p.parentId);
    }

    function _storeDelegation(
        uint256 id,
        DelegationParams calldata p,
        address grantor,
        uint64 effectiveValidFrom,
        uint32 effectiveMaxUses
    ) internal {
        Delegation storage d = delegations[id];
        d.grantor = grantor;
        d.delegate = p.delegate;
        d.scopeId = p.scopeId;
        d.parentId = p.parentId;
        d.createdAt = uint64(block.timestamp);
        d.validFrom = effectiveValidFrom;
        d.validUntil = p.validUntil;
        d.maxUses = effectiveMaxUses;
        d.limitPerUse = p.limitPerUse;
        d.totalLimit = p.totalLimit;
        d.detailsHash = p.detailsHash;
        d.canSubDelegate = p.canSubDelegate;
    }

    function _storeRules(
        uint256 id,
        DelegationParams calldata p,
        uint64 effectiveValidFrom
    ) internal {
        Rules storage r = rules[id];
        r.allowlistRoot = p.allowlistRoot;
        r.coSigner = p.coSigner;
        r.triggerOracle = p.triggerOracle;
        r.periodSeconds = p.periodSeconds;
        r.periodLimit = p.periodLimit;
        r.periodStart = p.periodSeconds > 0 ? effectiveValidFrom : 0;
        r.allowedDaysMask = p.allowedDaysMask;
        r.startMinute = p.startMinute;
        r.endMinute = p.endMinute;
        r.utcOffsetMinutes = p.utcOffsetMinutes;
    }

    function _validateWindowConfig(
        uint8 mask,
        uint16 startMinute,
        uint16 endMinute,
        int16 utcOffsetMinutes
    ) internal pure {
        if (mask > 127) revert InvalidTimeWindow();
        if (mask == 0) {
            if (startMinute != 0 || endMinute != 0) revert InvalidTimeWindow();
        } else {
            if (
                startMinute >= endMinute ||
                endMinute > 1440 ||
                utcOffsetMinutes < -720 ||
                utcOffsetMinutes > 840
            ) {
                revert InvalidTimeWindow();
            }
        }
    }

    function _validateSubDelegation(
        DelegationParams calldata p,
        address grantor,
        Scope storage s,
        uint64 effectiveValidFrom,
        uint32 effectiveMaxUses
    ) internal view {
        Delegation storage parent = delegations[p.parentId];
        Rules storage parentRules = rules[p.parentId];

        if (parent.grantor == address(0)) revert DelegationNotFound(p.parentId);
        if (grantor != parent.delegate) revert NotParentDelegate();
        if (p.scopeId != parent.scopeId) revert ScopeMismatch();
        if (!parent.canSubDelegate || !s.allowSubDelegation) {
            revert SubDelegationNotAllowed();
        }

        uint256 curr = p.parentId;
        uint256 depth = 0;
        while (curr != 0) {
            depth += 1;
            if (depth >= MAX_CHAIN_DEPTH) revert MaxChainDepthExceeded();
            if (!_isNodeCurrentlyActive(curr)) revert ParentNotValid(curr);
            curr = delegations[curr].parentId;
        }

        if (
            effectiveValidFrom < parent.validFrom ||
            p.validUntil > parent.validUntil
        ) {
            revert ChildExceedsParentBounds();
        }

        if (
            parent.limitPerUse > 0 &&
            (p.limitPerUse == 0 || p.limitPerUse > parent.limitPerUse)
        ) {
            revert ChildExceedsParentLimit();
        }

        if (parent.totalLimit > 0) {
            uint256 remainingTotal = parent.totalLimit - parent.usedTotal;
            if (p.totalLimit == 0 || p.totalLimit > remainingTotal) {
                revert ChildExceedsParentLimit();
            }
        }

        if (parent.maxUses > 0) {
            uint32 remainingUses = parent.maxUses - parent.usesCount;
            if (effectiveMaxUses == 0 || effectiveMaxUses > remainingUses) {
                revert ChildExceedsParentLimit();
            }
        }

        if (
            parentRules.periodLimit > 0 &&
            (p.periodLimit == 0 || p.periodLimit > parentRules.periodLimit)
        ) {
            revert ChildExceedsParentLimit();
        }

        if (
            parentRules.allowlistRoot != bytes32(0) &&
            p.allowlistRoot != parentRules.allowlistRoot
        ) {
            revert ChildAllowlistMismatch();
        }

        if (parentRules.allowedDaysMask != 0) {
            if (
                p.allowedDaysMask == 0 ||
                (p.allowedDaysMask & parentRules.allowedDaysMask) !=
                p.allowedDaysMask ||
                p.utcOffsetMinutes != parentRules.utcOffsetMinutes ||
                p.startMinute < parentRules.startMinute ||
                p.endMinute > parentRules.endMinute
            ) {
                revert ChildExceedsParentWindow();
            }
        }
    }

    function _isNodeCurrentlyActive(uint256 id) internal view returns (bool) {
        Delegation storage d = delegations[id];
        Rules storage r = rules[id];
        if (d.revoked) return false;
        if (r.coSigner != address(0) && !d.coSignerApproved) return false;
        if (r.triggerOracle != address(0) && !d.triggerFired) return false;
        if (block.timestamp < d.validFrom || block.timestamp >= d.validUntil) {
            return false;
        }
        if (d.maxUses > 0 && d.usesCount >= d.maxUses) return false;
        if (d.totalLimit > 0 && d.usedTotal >= d.totalLimit) return false;
        return true;
    }

    function _verify(
        uint256 id,
        address delegate,
        bytes32 scopeId,
        uint256 amount,
        bytes32 refHash,
        bytes32[] calldata proof
    ) internal view returns (bool, ReasonCode) {
        if (paused()) return (false, ReasonCode.PAUSED);

        Delegation storage d = delegations[id];
        if (d.grantor == address(0)) return (false, ReasonCode.NOT_FOUND);
        if (d.revoked) return (false, ReasonCode.REVOKED);

        if (
            d.parentId != 0 &&
            !_verifyAncestors(d.parentId, amount, refHash, proof)
        ) {
            return (false, ReasonCode.PARENT_INVALID);
        }

        Rules storage r = rules[id];
        if (r.coSigner != address(0) && !d.coSignerApproved) {
            return (false, ReasonCode.PENDING_APPROVAL);
        }
        if (r.triggerOracle != address(0) && !d.triggerFired) {
            return (false, ReasonCode.TRIGGER_NOT_FIRED);
        }
        if (block.timestamp < d.validFrom) {
            return (false, ReasonCode.NOT_YET_VALID);
        }
        if (block.timestamp >= d.validUntil) {
            return (false, ReasonCode.EXPIRED);
        }
        if (delegate != d.delegate) return (false, ReasonCode.WRONG_DELEGATE);
        if (scopeId != d.scopeId) return (false, ReasonCode.WRONG_SCOPE);

        if (
            (d.maxUses > 0 && d.usesCount >= d.maxUses) ||
            (d.totalLimit > 0 && d.usedTotal >= d.totalLimit)
        ) {
            return (false, ReasonCode.CONSUMED);
        }

        if (r.allowedDaysMask != 0 && !_isInTimeWindow(r)) {
            return (false, ReasonCode.OUTSIDE_TIME_WINDOW);
        }
        if (d.limitPerUse > 0 && amount > d.limitPerUse) {
            return (false, ReasonCode.OVER_LIMIT);
        }
        if (d.totalLimit > 0 && d.usedTotal + amount > d.totalLimit) {
            return (false, ReasonCode.OVER_TOTAL_LIMIT);
        }
        if (
            r.periodSeconds > 0 &&
            _effectiveUsedInPeriod(r) + amount > r.periodLimit
        ) {
            return (false, ReasonCode.OVER_PERIOD_LIMIT);
        }
        if (
            r.allowlistRoot != bytes32(0) &&
            !_isInAllowlist(r.allowlistRoot, refHash, proof)
        ) {
            return (false, ReasonCode.NOT_IN_ALLOWLIST);
        }

        return (true, ReasonCode.OK);
    }

    function _verifyAncestors(
        uint256 startParentId,
        uint256 amount,
        bytes32 refHash,
        bytes32[] calldata proof
    ) internal view returns (bool) {
        uint256 curr = startParentId;
        uint256 steps = 0;
        while (curr != 0 && steps < MAX_CHAIN_DEPTH) {
            Delegation storage anc = delegations[curr];
            Rules storage ancRules = rules[curr];

            if (!_isNodeCurrentlyActive(curr)) return false;
            if (ancRules.allowedDaysMask != 0 && !_isInTimeWindow(ancRules)) {
                return false;
            }
            if (anc.limitPerUse > 0 && amount > anc.limitPerUse) return false;
            if (anc.totalLimit > 0 && anc.usedTotal + amount > anc.totalLimit) {
                return false;
            }
            if (
                ancRules.periodSeconds > 0 &&
                _effectiveUsedInPeriod(ancRules) + amount > ancRules.periodLimit
            ) {
                return false;
            }
            if (
                ancRules.allowlistRoot != bytes32(0) &&
                !_isInAllowlist(ancRules.allowlistRoot, refHash, proof)
            ) {
                return false;
            }

            curr = anc.parentId;
            steps += 1;
        }
        return true;
    }

    function _effectiveUsedInPeriod(
        Rules storage r
    ) internal view returns (uint256) {
        if (
            r.periodStart == 0 ||
            block.timestamp >= uint256(r.periodStart) + uint256(r.periodSeconds)
        ) {
            return 0;
        }
        return r.usedInPeriod;
    }

    function _isInTimeWindow(Rules storage r) internal view returns (bool) {
        int256 localTsSigned = int256(block.timestamp) +
            int256(r.utcOffsetMinutes) *
            60;
        if (localTsSigned < 0) return false;
        uint256 localTs = uint256(localTsSigned);

        uint8 dow = uint8(((localTs / 86400) + 4) % 7);
        if ((r.allowedDaysMask & (uint8(1) << dow)) == 0) {
            return false;
        }

        uint16 minuteOfDay = uint16((localTs % 86400) / 60);
        return minuteOfDay >= r.startMinute && minuteOfDay < r.endMinute;
    }

    function _isInAllowlist(
        bytes32 root,
        bytes32 refHash,
        bytes32[] calldata proof
    ) internal pure returns (bool) {
        if (refHash == bytes32(0)) return false;
        bytes32 leaf = keccak256(bytes.concat(keccak256(abi.encode(refHash))));
        return MerkleProof.verifyCalldata(proof, root, leaf);
    }

    function _hashParams(
        DelegationParams calldata p
    ) internal pure returns (bytes32) {
        bytes memory part1 = abi.encode(
            DELEGATION_PARAMS_TYPEHASH,
            p.delegate,
            p.scopeId,
            p.parentId,
            p.validFrom,
            p.validUntil,
            p.maxUses,
            p.limitPerUse,
            p.totalLimit
        );
        bytes memory part2 = abi.encode(
            p.detailsHash,
            p.canSubDelegate,
            p.allowlistRoot,
            p.coSigner,
            p.triggerOracle,
            p.periodSeconds,
            p.periodLimit
        );
        bytes memory part3 = abi.encode(
            p.allowedDaysMask,
            p.startMinute,
            p.endMinute,
            p.utcOffsetMinutes
        );
        return keccak256(bytes.concat(part1, part2, part3));
    }

    function _verifyRevokeSig(
        uint256 id,
        address grantor,
        uint256 deadline,
        bytes calldata sig
    ) internal view returns (address) {
        bytes32 digestGrantor = _hashTypedDataV4(
            keccak256(
                abi.encode(
                    REVOKE_DELEGATION_TYPEHASH,
                    id,
                    nonces[grantor],
                    deadline
                )
            )
        );
        (address recoveredGrantor, ECDSA.RecoverError err1, ) = ECDSA.tryRecover(
            digestGrantor,
            sig
        );
        if (
            err1 == ECDSA.RecoverError.NoError && recoveredGrantor == grantor
        ) {
            return grantor;
        }

        address guardian = guardianOf[grantor];
        if (guardian != address(0)) {
            bytes32 digestGuardian = _hashTypedDataV4(
                keccak256(
                    abi.encode(
                        REVOKE_DELEGATION_TYPEHASH,
                        id,
                        nonces[guardian],
                        deadline
                    )
                )
            );
            (
                address recoveredGuardian,
                ECDSA.RecoverError err2,

            ) = ECDSA.tryRecover(digestGuardian, sig);
            if (
                err2 == ECDSA.RecoverError.NoError &&
                recoveredGuardian == guardian
            ) {
                return guardian;
            }
        }

        revert InvalidSignature();
    }

    function _executeRevoke(
        uint256 id,
        Delegation storage d,
        address revoker
    ) internal {
        if (d.revoked) revert AlreadyRevoked(id);
        d.revoked = true;
        emit Revoked(id, revoker, uint64(block.timestamp));
    }

    function _removeWard(address guardian, address ward) internal {
        uint256 idxPlusOne = _wardIndexPlusOne[guardian][ward];
        if (idxPlusOne == 0) return;

        uint256 idx = idxPlusOne - 1;
        address[] storage wards = _wardsOf[guardian];
        uint256 lastIdx = wards.length - 1;

        if (idx != lastIdx) {
            address lastWard = wards[lastIdx];
            wards[idx] = lastWard;
            _wardIndexPlusOne[guardian][lastWard] = idx + 1;
        }

        wards.pop();
        delete _wardIndexPlusOne[guardian][ward];
    }
}
