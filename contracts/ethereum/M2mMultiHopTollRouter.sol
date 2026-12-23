// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IERC20Credits {
    function transferFrom(address sender, address recipient, uint256 amount) external returns (bool);
}

/**
 * @title M2mMultiHopTollRouter
 * @notice Deterministic Multi-Hop Checkpoint & TTL Extension Router for M2M Agents.
 *         Requires automated bots to pay a micro-toll per state transition or TTL extension
 *         before emitting an on-chain cryptographic handoff digest to the target domain.
 */
contract M2mMultiHopTollRouter {
    struct RouteSession {
        address caller;
        bytes32 destinationDomainHash;
        bytes32 stateCommitment;
        uint8 currentHop;
        uint8 requiredHops;
        uint64 expiresAt;
        uint128 totalPaidWei;
        bool completed;
    }

    address public immutable relayOperator;
    IERC20Credits public immutable creditToken;
    uint256 public immutable baseHopTollWei;
    uint256 public immutable ttlExtensionTollWei;
    uint256 public immutable hopCreditCost;
    uint64 public immutable baseTtlSeconds;
    uint64 public immutable ttlExtensionSeconds;

    uint256 private _locked = 1;
    mapping(bytes32 => RouteSession) public routes;

    event RouteOpened(
        bytes32 indexed routeId,
        address indexed caller,
        bytes32 indexed destinationDomainHash,
        uint8 requiredHops,
        uint64 expiresAt,
        bytes32 stateCommitment,
        uint256 paidWei
    );

    event HopAdvanced(
        bytes32 indexed routeId,
        address indexed caller,
        uint8 hopCompleted,
        uint8 requiredHops,
        bytes32 nextCommitment,
        uint64 expiresAt,
        uint256 paidWei
    );

    event RouteTtlExtended(
        bytes32 indexed routeId,
        address indexed caller,
        uint64 newExpiresAt,
        uint256 paidWei
    );

    event RouteHandoffAuthorized(
        bytes32 indexed routeId,
        address indexed caller,
        bytes32 indexed destinationDomainHash,
        bytes32 finalReceiptDigest,
        uint256 totalPaidWei
    );

    error Unauthorized();
    error InvalidHopConfiguration();
    error RouteAlreadyExists();
    error RouteNotFound();
    error RouteExpired(uint64 expiredAt, uint64 currentTimestamp);
    error RouteAlreadyCompleted();
    error InsufficientHopToll(uint256 sent, uint256 required);
    error CreditTransferFailed();
    error ReentrancyBlocked();

    modifier nonReentrant() {
        if (_locked != 1) revert ReentrancyBlocked();
        _locked = 2;
        _;
        _locked = 1;
    }

    constructor(
        address _creditToken,
        uint256 _baseHopTollWei,
        uint256 _ttlExtensionTollWei,
        uint256 _hopCreditCost,
        uint64 _baseTtlSeconds,
        uint64 _ttlExtensionSeconds
    ) {
        relayOperator = msg.sender;
        creditToken = IERC20Credits(_creditToken);
        baseHopTollWei = _baseHopTollWei;
        ttlExtensionTollWei = _ttlExtensionTollWei;
        hopCreditCost = _hopCreditCost;
        baseTtlSeconds = _baseTtlSeconds;
        ttlExtensionSeconds = _ttlExtensionSeconds;
    }

    /// @notice Opens a multi-hop M2M checkpoint route and completes Hop 1.
    function openRoute(
        bytes32 routeId,
        bytes32 destinationDomainHash,
        uint8 requiredHops,
        bytes32 initialCommitment
    ) external payable nonReentrant {
        if (requiredHops < 2 || requiredHops > 8 || destinationDomainHash == bytes32(0)) {
            revert InvalidHopConfiguration();
        }
        if (routes[routeId].caller != address(0)) {
            revert RouteAlreadyExists();
        }
        _collectHopToll(msg.sender, msg.value, baseHopTollWei);

        uint64 expiresAt = uint64(block.timestamp) + baseTtlSeconds;
        bytes32 commitment = keccak256(
            abi.encodePacked(routeId, msg.sender, destinationDomainHash, initialCommitment, uint8(1))
        );

        routes[routeId] = RouteSession({
            caller: msg.sender,
            destinationDomainHash: destinationDomainHash,
            stateCommitment: commitment,
            currentHop: 1,
            requiredHops: requiredHops,
            expiresAt: expiresAt,
            totalPaidWei: uint128(msg.value),
            completed: false
        });

        emit RouteOpened(
            routeId,
            msg.sender,
            destinationDomainHash,
            requiredHops,
            expiresAt,
            commitment,
            msg.value
        );
    }

    /// @notice Pays per-hop micro-toll, transitions deterministic state commitment, and emits handoff digest on final hop.
    function advanceHop(bytes32 routeId, bytes32 stateProof) external payable nonReentrant {
        RouteSession storage s = routes[routeId];
        if (s.caller == address(0)) revert RouteNotFound();
        if (s.caller != msg.sender) revert Unauthorized();
        if (s.completed) revert RouteAlreadyCompleted();
        if (uint64(block.timestamp) > s.expiresAt) {
            revert RouteExpired(s.expiresAt, uint64(block.timestamp));
        }

        _collectHopToll(msg.sender, msg.value, baseHopTollWei);

        uint8 nextHop = s.currentHop + 1;
        bytes32 nextCommitment = keccak256(
            abi.encodePacked(s.stateCommitment, nextHop, stateProof, block.chainid)
        );

        s.currentHop = nextHop;
        s.stateCommitment = nextCommitment;
        s.totalPaidWei += uint128(msg.value);

        emit HopAdvanced(routeId, msg.sender, nextHop, s.requiredHops, nextCommitment, s.expiresAt, msg.value);

        if (nextHop >= s.requiredHops) {
            s.completed = true;
            bytes32 receiptDigest = keccak256(
                abi.encodePacked("M2M_HANDOFF_V1", routeId, msg.sender, s.destinationDomainHash, nextCommitment)
            );
            emit RouteHandoffAuthorized(
                routeId,
                msg.sender,
                s.destinationDomainHash,
                receiptDigest,
                s.totalPaidWei
            );
        }
    }

    /// @notice Extends the execution TTL window of an active multi-hop session for a deterministic micro-fee.
    function extendTtl(bytes32 routeId, uint8 extensionUnits) external payable nonReentrant {
        if (extensionUnits == 0 || extensionUnits > 10) revert InvalidHopConfiguration();
        RouteSession storage s = routes[routeId];
        if (s.caller == address(0)) revert RouteNotFound();
        if (s.caller != msg.sender) revert Unauthorized();
        if (s.completed) revert RouteAlreadyCompleted();

        uint256 requiredFee = ttlExtensionTollWei * uint256(extensionUnits);
        if (msg.value < requiredFee) revert InsufficientHopToll(msg.value, requiredFee);

        uint64 baseline = uint64(block.timestamp) > s.expiresAt ? uint64(block.timestamp) : s.expiresAt;
        uint64 newExpiry = baseline + (ttlExtensionSeconds * uint64(extensionUnits));
        s.expiresAt = newExpiry;
        s.totalPaidWei += uint128(msg.value);

        emit RouteTtlExtended(routeId, msg.sender, newExpiry, msg.value);
    }

    /// @notice Withdraws accumulated hop tolls to the relay operator treasury.
    function sweepProtocolTolls(address payable recipient, uint256 amountWei) external nonReentrant {
        if (msg.sender != relayOperator || recipient == address(0)) revert Unauthorized();
        (bool ok, ) = recipient.call{value: amountWei}("");
        require(ok, "ETH_SWEEP_FAILED");
    }

    function _collectHopToll(address payer, uint256 sentWei, uint256 requiredWei) internal {
        if (sentWei >= requiredWei) {
            return;
        }
        if (address(creditToken) != address(0) && hopCreditCost > 0) {
            bool transferred = creditToken.transferFrom(payer, relayOperator, hopCreditCost);
            if (!transferred) revert CreditTransferFailed();
            return;
        }
        revert InsufficientHopToll(sentWei, requiredWei);
    }
}
