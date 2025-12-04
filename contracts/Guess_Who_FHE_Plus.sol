pragma solidity ^0.8.24;

import { FHE, euint32, ebool } from "@fhevm/solidity/lib/FHE.sol";
import { SepoliaConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract GuessWhoFHE is SepoliaConfig {
    using FHE for euint32;
    using FHE for ebool;

    error NotOwner();
    error NotProvider();
    error Paused();
    error CooldownActive();
    error BatchClosed();
    error BatchOpen();
    error InvalidBatch();
    error InvalidState();
    error StaleWrite();
    error NotInitialized();
    error InvalidRequest();
    error InvalidDecryption();

    event ProviderAdded(address indexed provider);
    event ProviderRemoved(address indexed provider);
    event Paused();
    event Unpaused();
    event CooldownUpdated(uint256 newCooldown);
    event BatchOpened(uint256 indexed batchId, uint256 maxSubmissions);
    event BatchClosed(uint256 indexed batchId);
    event CharacterSubmitted(address indexed owner, uint256 indexed characterId, uint256 batchId);
    event QuerySubmitted(address indexed owner, uint256 indexed queryId, uint256 batchId);
    event DecryptionRequested(uint256 indexed requestId, uint256 indexed batchId, bytes32 stateHash);
    event DecryptionComplete(uint256 indexed requestId, uint256 indexed batchId, uint256 result);
    event BatchResult(uint256 indexed batchId, uint256 result);

    bool public paused;
    uint256 public cooldownSeconds;
    uint256 public currentBatchId;
    uint256 public constant MAX_SUBMISSIONS_PER_BATCH = 10;

    mapping(address => bool) public isProvider;
    mapping(address => uint256) public lastActionAt;
    mapping(uint256 => Batch) public batches;
    mapping(uint256 => DecryptionContext) public decryptionContexts;
    mapping(uint256 => mapping(address => uint256)) public characterSubmissions;
    mapping(uint256 => mapping(address => uint256)) public querySubmissions;
    mapping(uint256 => uint256) public batchResults;

    struct Character {
        euint32 encryptedAttributes;
        ebool encryptedIsMale;
        ebool encryptedHasLongHair;
    }

    struct Query {
        ebool encryptedIsMale;
        ebool encryptedHasLongHair;
    }

    struct Batch {
        bool isOpen;
        uint256 submissionCount;
        uint256 modelVersion;
        uint256 result;
        mapping(uint256 => Character) characters;
        mapping(uint256 => Query) queries;
    }

    struct DecryptionContext {
        uint256 batchId;
        bytes32 stateHash;
        bool processed;
    }

    modifier onlyOwner() {
        if (msg.sender != owner()) revert NotOwner();
        _;
    }

    modifier onlyProvider() {
        if (!isProvider[msg.sender]) revert NotProvider();
        _;
    }

    modifier whenNotPaused() {
        if (paused) revert Paused();
        _;
    }

    modifier checkCooldown() {
        if (block.timestamp < lastActionAt[msg.sender] + cooldownSeconds) {
            revert CooldownActive();
        }
        lastActionAt[msg.sender] = block.timestamp;
        _;
    }

    constructor() {
        cooldownSeconds = 30;
        _openNewBatch(1);
    }

    function pause() external onlyOwner {
        paused = true;
        emit Paused();
    }

    function unpause() external onlyOwner {
        paused = false;
        emit Unpaused();
    }

    function setCooldown(uint256 newCooldown) external onlyOwner {
        cooldownSeconds = newCooldown;
        emit CooldownUpdated(newCooldown);
    }

    function addProvider(address provider) external onlyOwner {
        isProvider[provider] = true;
        emit ProviderAdded(provider);
    }

    function removeProvider(address provider) external onlyOwner {
        isProvider[provider] = false;
        emit ProviderRemoved(provider);
    }

    function openNewBatch() external onlyOwner {
        currentBatchId++;
        _openNewBatch(currentBatchId);
    }

    function closeBatch(uint256 batchId) external onlyOwner {
        Batch storage batch = batches[batchId];
        if (!batch.isOpen) revert BatchClosed();
        batch.isOpen = false;
        emit BatchClosed(batchId);
    }

    function submitCharacter(
        uint256 batchId,
        euint32 encryptedAttributes,
        ebool encryptedIsMale,
        ebool encryptedHasLongHair
    ) external onlyProvider whenNotPaused checkCooldown {
        Batch storage batch = batches[batchId];
        if (!batch.isOpen) revert BatchClosed();
        if (batch.submissionCount >= MAX_SUBMISSIONS_PER_BATCH) revert InvalidBatch();

        uint256 characterId = batch.submissionCount;
        batch.characters[characterId] = Character({
            encryptedAttributes: encryptedAttributes,
            encryptedIsMale: encryptedIsMale,
            encryptedHasLongHair: encryptedHasLongHair
        });
        characterSubmissions[batchId][msg.sender] = characterId;
        batch.submissionCount++;

        emit CharacterSubmitted(msg.sender, characterId, batchId);
    }

    function submitQuery(
        uint256 batchId,
        ebool encryptedIsMale,
        ebool encryptedHasLongHair
    ) external onlyProvider whenNotPaused checkCooldown {
        Batch storage batch = batches[batchId];
        if (!batch.isOpen) revert BatchClosed();
        if (batch.submissionCount >= MAX_SUBMISSIONS_PER_BATCH) revert InvalidBatch();

        uint256 queryId = batch.submissionCount;
        batch.queries[queryId] = Query({
            encryptedIsMale: encryptedIsMale,
            encryptedHasLongHair: encryptedHasLongHair
        });
        querySubmissions[batchId][msg.sender] = queryId;
        batch.submissionCount++;

        emit QuerySubmitted(msg.sender, queryId, batchId);
    }

    function requestBatchResultDecryption(uint256 batchId) external onlyProvider whenNotPaused checkCooldown {
        Batch storage batch = batches[batchId];
        if (batch.submissionCount == 0) revert InvalidBatch();

        euint32 memory resultAcc = FHE.asEuint32(0);
        bytes32[] memory cts = new bytes32[](batch.submissionCount);

        for (uint256 i = 0; i < batch.submissionCount; i++) {
            Character storage character = batch.characters[i];
            Query storage query = batch.queries[i];

            ebool memory match = FHE.and(
                FHE.eq(character.encryptedIsMale, query.encryptedIsMale),
                FHE.eq(character.encryptedHasLongHair, query.encryptedHasLongHair)
            );
            euint32 memory score = FHE.mul(character.encryptedAttributes, FHE.asEuint32(match));
            resultAcc = FHE.add(resultAcc, score);
            cts[i] = FHE.toBytes32(score);
        }

        bytes32 stateHash = _hashCiphertexts(cts);
        uint256 requestId = FHE.requestDecryption(cts, this.finalizeBatchResult.selector);

        decryptionContexts[requestId] = DecryptionContext({
            batchId: batchId,
            stateHash: stateHash,
            processed: false
        });

        emit DecryptionRequested(requestId, batchId, stateHash);
    }

    function finalizeBatchResult(
        uint256 requestId,
        bytes memory cleartexts,
        bytes memory proof
    ) public {
        if (decryptionContexts[requestId].processed) revert InvalidRequest();

        DecryptionContext storage context = decryptionContexts[requestId];
        Batch storage batch = batches[context.batchId];

        bytes32[] memory cts = new bytes32[](batch.submissionCount);
        for (uint256 i = 0; i < batch.submissionCount; i++) {
            Character storage character = batch.characters[i];
            Query storage query = batch.queries[i];

            ebool memory match = FHE.and(
                FHE.eq(character.encryptedIsMale, query.encryptedIsMale),
                FHE.eq(character.encryptedHasLongHair, query.encryptedHasLongHair)
            );
            euint32 memory score = FHE.mul(character.encryptedAttributes, FHE.asEuint32(match));
            cts[i] = FHE.toBytes32(score);
        }

        bytes32 currHash = _hashCiphertexts(cts);
        if (currHash != context.stateHash) revert InvalidState();

        try FHE.checkSignatures(requestId, cleartexts, proof) {
            uint256 totalScore;
            for (uint256 i = 0; i < batch.submissionCount; i++) {
                totalScore += abi.decode(cleartexts, (uint256));
                cleartexts = cleartexts[32:];
            }

            batch.result = totalScore;
            batchResults[context.batchId] = totalScore;
            context.processed = true;

            emit DecryptionComplete(requestId, context.batchId, totalScore);
            emit BatchResult(context.batchId, totalScore);
        } catch {
            revert InvalidDecryption();
        }
    }

    function getBatchResult(uint256 batchId) external view returns (uint256) {
        return batchResults[batchId];
    }

    function _openNewBatch(uint256 batchId) internal {
        batches[batchId] = Batch({
            isOpen: true,
            submissionCount: 0,
            modelVersion: 1,
            result: 0
        });
        emit BatchOpened(batchId, MAX_SUBMISSIONS_PER_BATCH);
    }

    function _hashCiphertexts(bytes32[] memory cts) internal pure returns (bytes32) {
        return keccak256(abi.encode(cts, address(this)));
    }

    function _initIfNeeded(euint32 x) internal pure returns (euint32) {
        if (!FHE.isInitialized(x)) {
            x = FHE.asEuint32(0);
        }
        return x;
    }

    function _requireInitialized(euint32 x, string memory tag) internal pure {
        if (!FHE.isInitialized(x)) {
            revert NotInitialized();
        }
    }
}