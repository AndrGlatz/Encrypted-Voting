// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint32, externalEuint32} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title Encrypted Voting DApp
/// @notice A privacy-preserving voting system using FHEVM
/// @dev All voting operations are performed on encrypted data
contract EncryptedVoting is ZamaEthereumConfig {
    // Vote options: 0 = Abstain, 1 = Yes, 2 = No
    uint8 public constant VOTE_ABSTAIN = 0;
    uint8 public constant VOTE_YES = 1;
    uint8 public constant VOTE_NO = 2;
    uint8 public constant REVOKE_FLAG = 255; // Special flag for revocation

    struct Proposal {
        string title;
        string description;
        uint256 startTime;
        uint256 endTime;
        address creator;
        bool isActive;
        uint256 maxModifications; // Maximum number of vote modifications allowed
    }

    struct VoteRecord {
        bool hasVoted;
        uint256 voteCount; // Number of times user has voted/modified
        address delegatee; // Address this user has delegated to (if any)
        bool isDelegated; // Whether this user has delegated their vote
    }

    struct Delegation {
        address delegator;
        address delegatee;
        uint256 proposalId;
        bool isGlobal; // If true, applies to all proposals
        bool isActive;
    }

    // Mapping: proposalId => Proposal
    mapping(uint256 => Proposal) public proposals;
    
    // Mapping: proposalId => voter => VoteRecord
    mapping(uint256 => mapping(address => VoteRecord)) public voteRecords;
    
    // Mapping: delegator => delegatee => Delegation
    mapping(address => mapping(address => Delegation)) public delegations;
    
    // Encrypted vote counts per proposal
    // proposalId => voteOption => encrypted count
    mapping(uint256 => mapping(uint8 => euint32)) public encryptedVoteCounts;
    
    // Encrypted weighted vote counts per proposal
    mapping(uint256 => mapping(uint8 => euint32)) public encryptedWeightedVoteCounts;
    
    // Total encrypted vote count per proposal
    mapping(uint256 => euint32) public encryptedTotalVotes;
    
    // Total encrypted weighted vote count per proposal
    mapping(uint256 => euint32) public encryptedTotalWeightedVotes;

    // Proposal counter
    uint256 public proposalCounter;

    // Token contract for weighted voting (optional, can be zero address)
    address public tokenContract;

    // Events
    event ProposalCreated(
        uint256 indexed proposalId,
        address indexed creator,
        string title,
        uint256 startTime,
        uint256 endTime
    );
    
    event VoteCast(
        uint256 indexed proposalId,
        address indexed voter,
        uint256 voteCount
    );
    
    event VoteRevoked(
        uint256 indexed proposalId,
        address indexed voter
    );
    
    event DelegationCreated(
        address indexed delegator,
        address indexed delegatee,
        uint256 indexed proposalId,
        bool isGlobal
    );
    
    event DelegationRevoked(
        address indexed delegator,
        address indexed delegatee,
        uint256 indexed proposalId
    );
    
    event ProposalFinalized(
        uint256 indexed proposalId
    );

    modifier onlyActiveProposal(uint256 proposalId) {
        require(proposals[proposalId].isActive, "Proposal not active");
        require(
            block.timestamp >= proposals[proposalId].startTime &&
            block.timestamp <= proposals[proposalId].endTime,
            "Proposal voting period not active"
        );
        _;
    }

    modifier onlyProposalCreator(uint256 proposalId) {
        require(
            proposals[proposalId].creator == msg.sender,
            "Only proposal creator can perform this action"
        );
        _;
    }

    constructor(address _tokenContract) {
        tokenContract = _tokenContract;
    }

    /// @notice Create a new voting proposal
    /// @param title Proposal title
    /// @param description Proposal description
    /// @param startTime Voting start timestamp
    /// @param endTime Voting end timestamp
    /// @param maxModifications Maximum number of vote modifications allowed per voter
    function createProposal(
        string memory title,
        string memory description,
        uint256 startTime,
        uint256 endTime,
        uint256 maxModifications
    ) external returns (uint256) {
        require(startTime < endTime, "Invalid time range");
        require(endTime > block.timestamp, "End time must be in the future");

        uint256 proposalId = proposalCounter++;
        
        proposals[proposalId] = Proposal({
            title: title,
            description: description,
            startTime: startTime,
            endTime: endTime,
            creator: msg.sender,
            isActive: true,
            maxModifications: maxModifications
        });

        emit ProposalCreated(proposalId, msg.sender, title, startTime, endTime);
        return proposalId;
    }

    /// @notice Cast an encrypted vote
    /// @param proposalId The proposal ID
    /// @param yesVote Encrypted 1 if voting Yes, 0 otherwise
    /// @param yesProof The input proof for the encrypted Yes vote
    /// @param noVote Encrypted 1 if voting No, 0 otherwise
    /// @param noProof The input proof for the encrypted No vote
    /// @param weight Encrypted weight (for weighted voting, can be 1 for simple voting)
    /// @param weightProof The input proof for the encrypted weight
    function castVote(
        uint256 proposalId,
        externalEuint32 yesVote,
        bytes calldata yesProof,
        externalEuint32 noVote,
        bytes calldata noProof,
        externalEuint32 weight,
        bytes calldata weightProof
    ) external onlyActiveProposal(proposalId) {
        Proposal storage proposal = proposals[proposalId];
        VoteRecord storage record = voteRecords[proposalId][msg.sender];

        // Check if user has delegated their vote
        require(!record.isDelegated, "Vote has been delegated");

        // Check modification limit
        if (record.hasVoted) {
            require(
                record.voteCount < proposal.maxModifications,
                "Maximum vote modifications reached"
            );
        }

        // Convert external encrypted values to internal
        euint32 encryptedYes = FHE.fromExternal(yesVote, yesProof);
        euint32 encryptedNo = FHE.fromExternal(noVote, noProof);
        euint32 encryptedWeight = FHE.fromExternal(weight, weightProof);

        // Initialize vote counts if this is the first vote
        if (!record.hasVoted) {
            record.hasVoted = true;
        }
        record.voteCount++;

        // Calculate weighted votes: weight * yesVote and weight * noVote
        euint32 weightedYes = FHE.mul(encryptedWeight, encryptedYes);
        euint32 weightedNo = FHE.mul(encryptedWeight, encryptedNo);
        
        // Add to encrypted vote counts
        encryptedWeightedVoteCounts[proposalId][VOTE_YES] = FHE.add(
            encryptedWeightedVoteCounts[proposalId][VOTE_YES],
            weightedYes
        );
        encryptedWeightedVoteCounts[proposalId][VOTE_NO] = FHE.add(
            encryptedWeightedVoteCounts[proposalId][VOTE_NO],
            weightedNo
        );

        // Add to unweighted encrypted vote counts
        encryptedVoteCounts[proposalId][VOTE_YES] = FHE.add(
            encryptedVoteCounts[proposalId][VOTE_YES],
            encryptedYes
        );
        encryptedVoteCounts[proposalId][VOTE_NO] = FHE.add(
            encryptedVoteCounts[proposalId][VOTE_NO],
            encryptedNo
        );
        
        // Add to total votes (one vote per user, weighted)
        euint32 totalVoteWeight = FHE.add(weightedYes, weightedNo);
        encryptedTotalWeightedVotes[proposalId] = FHE.add(
            encryptedTotalWeightedVotes[proposalId],
            totalVoteWeight
        );
        encryptedTotalVotes[proposalId] = FHE.add(
            encryptedTotalVotes[proposalId],
            FHE.asEuint32(1)
        );

        // Set ACL permissions for decryption
        FHE.allowThis(encryptedTotalVotes[proposalId]);
        FHE.allow(encryptedTotalVotes[proposalId], msg.sender);
        FHE.allowThis(encryptedTotalWeightedVotes[proposalId]);
        FHE.allow(encryptedTotalWeightedVotes[proposalId], msg.sender);
        FHE.allowThis(encryptedWeightedVoteCounts[proposalId][VOTE_YES]);
        FHE.allow(encryptedWeightedVoteCounts[proposalId][VOTE_YES], msg.sender);
        FHE.allowThis(encryptedWeightedVoteCounts[proposalId][VOTE_NO]);
        FHE.allow(encryptedWeightedVoteCounts[proposalId][VOTE_NO], msg.sender);
        FHE.allowThis(encryptedVoteCounts[proposalId][VOTE_YES]);
        FHE.allow(encryptedVoteCounts[proposalId][VOTE_YES], msg.sender);
        FHE.allowThis(encryptedVoteCounts[proposalId][VOTE_NO]);
        FHE.allow(encryptedVoteCounts[proposalId][VOTE_NO], msg.sender);

        emit VoteCast(proposalId, msg.sender, record.voteCount);
    }

    /// @notice Revoke a vote by subtracting the previous vote
    /// @param proposalId The proposal ID
    /// @param yesVote Encrypted 1 if original vote was Yes, 0 otherwise
    /// @param yesProof The input proof for the encrypted Yes vote
    /// @param noVote Encrypted 1 if original vote was No, 0 otherwise
    /// @param noProof The input proof for the encrypted No vote
    /// @param weight Encrypted weight to revoke
    /// @param weightProof The input proof for the encrypted weight
    function revokeVote(
        uint256 proposalId,
        externalEuint32 yesVote,
        bytes calldata yesProof,
        externalEuint32 noVote,
        bytes calldata noProof,
        externalEuint32 weight,
        bytes calldata weightProof
    ) external onlyActiveProposal(proposalId) {
        VoteRecord storage record = voteRecords[proposalId][msg.sender];
        require(record.hasVoted, "No vote to revoke");
        require(!record.isDelegated, "Cannot revoke delegated vote");

        euint32 encryptedYes = FHE.fromExternal(yesVote, yesProof);
        euint32 encryptedNo = FHE.fromExternal(noVote, noProof);
        euint32 encryptedWeight = FHE.fromExternal(weight, weightProof);

        // Calculate weighted votes to subtract
        euint32 weightedYes = FHE.mul(encryptedWeight, encryptedYes);
        euint32 weightedNo = FHE.mul(encryptedWeight, encryptedNo);
        
        // Subtract from encrypted vote counts
        encryptedWeightedVoteCounts[proposalId][VOTE_YES] = FHE.sub(
            encryptedWeightedVoteCounts[proposalId][VOTE_YES],
            weightedYes
        );
        encryptedWeightedVoteCounts[proposalId][VOTE_NO] = FHE.sub(
            encryptedWeightedVoteCounts[proposalId][VOTE_NO],
            weightedNo
        );

        // Subtract from unweighted encrypted vote counts
        encryptedVoteCounts[proposalId][VOTE_YES] = FHE.sub(
            encryptedVoteCounts[proposalId][VOTE_YES],
            encryptedYes
        );
        encryptedVoteCounts[proposalId][VOTE_NO] = FHE.sub(
            encryptedVoteCounts[proposalId][VOTE_NO],
            encryptedNo
        );
        
        // Subtract from total votes
        euint32 totalVoteWeight = FHE.add(weightedYes, weightedNo);
        encryptedTotalWeightedVotes[proposalId] = FHE.sub(
            encryptedTotalWeightedVotes[proposalId],
            totalVoteWeight
        );
        encryptedTotalVotes[proposalId] = FHE.sub(
            encryptedTotalVotes[proposalId],
            FHE.asEuint32(1)
        );

        // Set ACL permissions
        FHE.allowThis(encryptedTotalVotes[proposalId]);
        FHE.allow(encryptedTotalVotes[proposalId], msg.sender);
        FHE.allowThis(encryptedTotalWeightedVotes[proposalId]);
        FHE.allow(encryptedTotalWeightedVotes[proposalId], msg.sender);
        FHE.allowThis(encryptedWeightedVoteCounts[proposalId][VOTE_YES]);
        FHE.allow(encryptedWeightedVoteCounts[proposalId][VOTE_YES], msg.sender);
        FHE.allowThis(encryptedWeightedVoteCounts[proposalId][VOTE_NO]);
        FHE.allow(encryptedWeightedVoteCounts[proposalId][VOTE_NO], msg.sender);
        FHE.allowThis(encryptedVoteCounts[proposalId][VOTE_YES]);
        FHE.allow(encryptedVoteCounts[proposalId][VOTE_YES], msg.sender);
        FHE.allowThis(encryptedVoteCounts[proposalId][VOTE_NO]);
        FHE.allow(encryptedVoteCounts[proposalId][VOTE_NO], msg.sender);

        record.hasVoted = false;
        record.voteCount = 0;

        emit VoteRevoked(proposalId, msg.sender);
    }

    /// @notice Delegate voting power to another address
    /// @param delegatee Address to delegate to
    /// @param proposalId Proposal ID (0 for global delegation)
    /// @param isGlobal If true, delegate for all proposals
    function delegate(
        address delegatee,
        uint256 proposalId,
        bool isGlobal
    ) external {
        require(delegatee != address(0), "Invalid delegatee");
        require(delegatee != msg.sender, "Cannot delegate to self");

        VoteRecord storage record = voteRecords[proposalId][msg.sender];
        require(!record.hasVoted, "Cannot delegate after voting");

        record.isDelegated = true;
        record.delegatee = delegatee;

        delegations[msg.sender][delegatee] = Delegation({
            delegator: msg.sender,
            delegatee: delegatee,
            proposalId: isGlobal ? 0 : proposalId,
            isGlobal: isGlobal,
            isActive: true
        });

        emit DelegationCreated(msg.sender, delegatee, proposalId, isGlobal);
    }

    /// @notice Revoke a delegation
    /// @param delegatee Address to revoke delegation from
    /// @param proposalId Proposal ID
    function revokeDelegation(
        address delegatee,
        uint256 proposalId
    ) external {
        Delegation storage delegation = delegations[msg.sender][delegatee];
        require(delegation.isActive, "Delegation not active");
        require(
            delegation.isGlobal || delegation.proposalId == proposalId,
            "Delegation not for this proposal"
        );

        delegation.isActive = false;
        voteRecords[proposalId][msg.sender].isDelegated = false;
        voteRecords[proposalId][msg.sender].delegatee = address(0);

        emit DelegationRevoked(msg.sender, delegatee, proposalId);
    }

    /// @notice Cast a vote on behalf of a delegator
    /// @param proposalId The proposal ID
    /// @param delegator The address that delegated to msg.sender
    /// @param yesVote Encrypted 1 if voting Yes, 0 otherwise
    /// @param yesProof The input proof for the encrypted Yes vote
    /// @param noVote Encrypted 1 if voting No, 0 otherwise
    /// @param noProof The input proof for the encrypted No vote
    /// @param weight Encrypted weight
    /// @param weightProof The input proof for weight
    function castDelegatedVote(
        uint256 proposalId,
        address delegator,
        externalEuint32 yesVote,
        bytes calldata yesProof,
        externalEuint32 noVote,
        bytes calldata noProof,
        externalEuint32 weight,
        bytes calldata weightProof
    ) external onlyActiveProposal(proposalId) {
        Delegation storage delegation = delegations[delegator][msg.sender];
        require(delegation.isActive, "Delegation not active");
        require(
            delegation.isGlobal || delegation.proposalId == proposalId,
            "Delegation not for this proposal"
        );

        VoteRecord storage delegatorRecord = voteRecords[proposalId][delegator];
        require(!delegatorRecord.hasVoted, "Delegator already voted");

        // Convert external encrypted values to internal
        euint32 encryptedYes = FHE.fromExternal(yesVote, yesProof);
        euint32 encryptedNo = FHE.fromExternal(noVote, noProof);
        euint32 encryptedWeight = FHE.fromExternal(weight, weightProof);

        delegatorRecord.hasVoted = true;
        delegatorRecord.voteCount = 1;

        // Calculate weighted votes
        euint32 weightedYes = FHE.mul(encryptedWeight, encryptedYes);
        euint32 weightedNo = FHE.mul(encryptedWeight, encryptedNo);
        
        // Add to encrypted vote counts
        encryptedWeightedVoteCounts[proposalId][VOTE_YES] = FHE.add(
            encryptedWeightedVoteCounts[proposalId][VOTE_YES],
            weightedYes
        );
        encryptedWeightedVoteCounts[proposalId][VOTE_NO] = FHE.add(
            encryptedWeightedVoteCounts[proposalId][VOTE_NO],
            weightedNo
        );

        // Add to unweighted encrypted vote counts
        encryptedVoteCounts[proposalId][VOTE_YES] = FHE.add(
            encryptedVoteCounts[proposalId][VOTE_YES],
            encryptedYes
        );
        encryptedVoteCounts[proposalId][VOTE_NO] = FHE.add(
            encryptedVoteCounts[proposalId][VOTE_NO],
            encryptedNo
        );
        
        // Add to total votes
        euint32 totalVoteWeight = FHE.add(weightedYes, weightedNo);
        encryptedTotalWeightedVotes[proposalId] = FHE.add(
            encryptedTotalWeightedVotes[proposalId],
            totalVoteWeight
        );
        encryptedTotalVotes[proposalId] = FHE.add(
            encryptedTotalVotes[proposalId],
            FHE.asEuint32(1)
        );

        // Set ACL permissions (allow both delegator and delegatee to decrypt)
        FHE.allowThis(encryptedTotalVotes[proposalId]);
        FHE.allow(encryptedTotalVotes[proposalId], delegator);
        FHE.allow(encryptedTotalVotes[proposalId], msg.sender);
        FHE.allowThis(encryptedTotalWeightedVotes[proposalId]);
        FHE.allow(encryptedTotalWeightedVotes[proposalId], delegator);
        FHE.allow(encryptedTotalWeightedVotes[proposalId], msg.sender);
        FHE.allowThis(encryptedWeightedVoteCounts[proposalId][VOTE_YES]);
        FHE.allow(encryptedWeightedVoteCounts[proposalId][VOTE_YES], delegator);
        FHE.allow(encryptedWeightedVoteCounts[proposalId][VOTE_YES], msg.sender);
        FHE.allowThis(encryptedWeightedVoteCounts[proposalId][VOTE_NO]);
        FHE.allow(encryptedWeightedVoteCounts[proposalId][VOTE_NO], delegator);
        FHE.allow(encryptedWeightedVoteCounts[proposalId][VOTE_NO], msg.sender);
        FHE.allowThis(encryptedVoteCounts[proposalId][VOTE_YES]);
        FHE.allow(encryptedVoteCounts[proposalId][VOTE_YES], delegator);
        FHE.allow(encryptedVoteCounts[proposalId][VOTE_YES], msg.sender);
        FHE.allowThis(encryptedVoteCounts[proposalId][VOTE_NO]);
        FHE.allow(encryptedVoteCounts[proposalId][VOTE_NO], delegator);
        FHE.allow(encryptedVoteCounts[proposalId][VOTE_NO], msg.sender);

        emit VoteCast(proposalId, delegator, 1);
    }

    /// @notice Get encrypted vote counts for a proposal
    /// @param proposalId The proposal ID
    /// @return yesVotes Encrypted Yes votes
    /// @return noVotes Encrypted No votes
    /// @return totalVotes Encrypted total votes
    /// @return weightedYesVotes Encrypted weighted Yes votes
    /// @return weightedNoVotes Encrypted weighted No votes
    /// @return totalWeightedVotes Encrypted total weighted votes
    function getEncryptedVoteCounts(uint256 proposalId)
        external
        view
        returns (
            euint32 yesVotes,
            euint32 noVotes,
            euint32 totalVotes,
            euint32 weightedYesVotes,
            euint32 weightedNoVotes,
            euint32 totalWeightedVotes
        )
    {
        return (
            encryptedVoteCounts[proposalId][VOTE_YES],
            encryptedVoteCounts[proposalId][VOTE_NO],
            encryptedTotalVotes[proposalId],
            encryptedWeightedVoteCounts[proposalId][VOTE_YES],
            encryptedWeightedVoteCounts[proposalId][VOTE_NO],
            encryptedTotalWeightedVotes[proposalId]
        );
    }

    /// @notice Finalize a proposal (mark as inactive)
    /// @param proposalId The proposal ID
    function finalizeProposal(uint256 proposalId)
        external
        onlyProposalCreator(proposalId)
    {
        require(block.timestamp > proposals[proposalId].endTime, "Voting period not ended");
        proposals[proposalId].isActive = false;
        emit ProposalFinalized(proposalId);
    }

    /// @notice Get proposal information
    /// @param proposalId The proposal ID
    function getProposal(uint256 proposalId)
        external
        view
        returns (Proposal memory)
    {
        return proposals[proposalId];
    }

    /// @notice Check if a user has voted
    /// @param proposalId The proposal ID
    /// @param voter The voter address
    function hasVoted(uint256 proposalId, address voter)
        external
        view
        returns (bool)
    {
        return voteRecords[proposalId][voter].hasVoted;
    }
}

