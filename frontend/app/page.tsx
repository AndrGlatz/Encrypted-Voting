"use client";

import { useFhevm } from "../fhevm/useFhevm";
import { useInMemoryStorage } from "../hooks/useInMemoryStorage";
import { useMetaMaskEthersSigner } from "../hooks/metamask/useMetaMaskEthersSigner";
import { useEncryptedVoting } from "../hooks/useEncryptedVoting";
import { EncryptedVotingAddresses } from "../abi/EncryptedVotingAddresses";
import { useState, useMemo, useRef } from "react";
import { ethers } from "ethers";

export default function Home() {
  const { storage: fhevmDecryptionSignatureStorage } = useInMemoryStorage();
  const {
    provider,
    chainId,
    accounts,
    isConnected,
    connect,
    ethersSigner,
    ethersReadonlyProvider,
    sameChain,
    sameSigner,
    initialMockChains,
  } = useMetaMaskEthersSigner();

  const {
    instance: fhevmInstance,
    status: fhevmStatus,
    error: fhevmError,
  } = useFhevm({
    provider,
    chainId,
    initialMockChains,
    enabled: true,
  });

  const [message, setMessage] = useState<string>("");
  const [proposals, setProposals] = useState<any[]>([]);
  const [selectedProposalId, setSelectedProposalId] = useState<number | null>(null);
  const [voteOption, setVoteOption] = useState<"yes" | "no" | "abstain">("yes");
  const [voteCounts, setVoteCounts] = useState<any>(null);
  const [proposalInfo, setProposalInfo] = useState<{ title: string; description: string; maxModifications: number } | null>(null);
  const [proposalSearchError, setProposalSearchError] = useState<string>("");
  
  // Get contract address from chainId
  const contractAddress = useMemo(() => {
    if (!chainId) return undefined;
    const entry = EncryptedVotingAddresses[chainId.toString() as keyof typeof EncryptedVotingAddresses];
    if (entry && entry.address !== ethers.ZeroAddress) {
      return entry.address;
    }
    return undefined;
  }, [chainId]);

  const sameChainRef = useRef((id: number | undefined) => id === chainId);
  const sameSignerRef = useRef((signer: ethers.JsonRpcSigner | undefined) => {
    return signer?.address === ethersSigner?.address;
  });

  const {
    isDeployed,
    isLoading: votingLoading,
    message: votingMessage,
    createProposal,
    castVote,
    decryptVoteCounts,
    getProposal,
  } = useEncryptedVoting({
    instance: fhevmInstance,
    fhevmDecryptionSignatureStorage,
    eip1193Provider: provider,
    chainId,
    ethersSigner,
    ethersReadonlyProvider,
    sameChain: sameChainRef,
    sameSigner: sameSignerRef,
    contractAddress,
  });

  // Proposal form state
  const [proposalTitle, setProposalTitle] = useState("");
  const [proposalDescription, setProposalDescription] = useState("");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [maxModifications, setMaxModifications] = useState("0");

  const handleCreateProposal = async () => {
    if (!proposalTitle || !proposalDescription || !startTime || !endTime) {
      setMessage("Please fill in all required fields");
      return;
    }

    try {
      const start = Math.floor(new Date(startTime).getTime() / 1000);
      const end = Math.floor(new Date(endTime).getTime() / 1000);
      const result = await createProposal?.(proposalTitle, proposalDescription, start, end, parseInt(maxModifications) || 0);
      
      // The result contains { receipt, proposalId }
      if (result && result.proposalId !== null && result.proposalId !== undefined) {
        setMessage(`Proposal #${result.proposalId} created successfully!`);
      } else {
        setMessage("Proposal created successfully!");
      }
      
      setProposalTitle("");
      setProposalDescription("");
      setStartTime("");
      setEndTime("");
      setMaxModifications("0");
    } catch (error: any) {
      setMessage(`Failed to create proposal: ${error.message}`);
    }
  };

  const handleCastVote = async () => {
    if (selectedProposalId === null) {
      setMessage("Please select a proposal");
      return;
    }

    try {
      await castVote?.(selectedProposalId, voteOption, 1);
      setMessage("Vote cast successfully!");
    } catch (error: any) {
      setMessage(`Failed to cast vote: ${error.message}`);
    }
  };

  const handleDecryptVotes = async () => {
    if (selectedProposalId === null) {
      setMessage("Please select a proposal");
      return;
    }

    try {
      const counts = await decryptVoteCounts?.(selectedProposalId);
      setVoteCounts(counts);
      setMessage("Vote results decrypted successfully!");
    } catch (error: any) {
      setMessage(`Failed to decrypt: ${error.message}`);
    }
  };

  const handleSearchProposal = async (proposalId: number | null) => {
    if (proposalId === null || proposalId < 0) {
      setProposalInfo(null);
      setProposalSearchError("");
      return;
    }

    setProposalSearchError("");
    setProposalInfo(null);

    try {
      const proposal = await getProposal?.(proposalId);
      if (proposal) {
        setProposalInfo({
          title: proposal.title,
          description: proposal.description,
          maxModifications: proposal.maxModifications,
        });
        setProposalSearchError("");
      } else {
        setProposalInfo(null);
        setProposalSearchError(`Proposal with ID ${proposalId} does not exist.`);
      }
    } catch (error: any) {
      setProposalInfo(null);
      setProposalSearchError(`Failed to fetch proposal: ${error.message}`);
    }
  };

  const handleProposalIdChange = (value: string) => {
    const id = value ? parseInt(value) : null;
    setSelectedProposalId(id);
    if (id !== null && id >= 0) {
      handleSearchProposal(id);
    } else {
      setProposalInfo(null);
      setProposalSearchError("");
    }
  };

  if (!isConnected) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-900">
        <div className="text-center space-y-8 px-6">
          <div className="space-y-4">
            <div className="inline-block p-4 bg-blue-600 rounded-2xl mb-4">
              <svg className="w-16 h-16 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
              </svg>
            </div>
            <h1 className="text-5xl font-bold text-white mb-2">SecureVote</h1>
            <p className="text-xl text-slate-300 max-w-md mx-auto">
              Privacy-Preserving Blockchain Voting Platform
            </p>
            <p className="text-sm text-slate-400 max-w-lg mx-auto">
              Fully homomorphic encryption ensures your vote remains private while maintaining transparency
            </p>
          </div>
          <button
            className="bg-blue-600 hover:bg-blue-700 text-white font-semibold py-4 px-10 rounded-xl text-lg transition-all duration-200 shadow-lg hover:shadow-xl transform hover:-translate-y-0.5"
            onClick={connect}
          >
            Connect Wallet
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-900">
      {/* Header */}
      <div className="bg-slate-800 border-b border-slate-700 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-6 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <div className="p-2 bg-blue-600 rounded-lg">
                <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                </svg>
              </div>
              <h1 className="text-2xl font-bold text-white">SecureVote</h1>
            </div>
            <div className="flex items-center space-x-4">
              <div className="text-right">
                <p className="text-xs text-slate-400">Connected Account</p>
                <p className="text-sm text-white font-mono">{accounts?.[0]?.slice(0, 6)}...{accounts?.[0]?.slice(-4)}</p>
              </div>
              <div className="px-3 py-2 bg-slate-700 rounded-lg">
                <p className="text-xs text-slate-400">Chain ID</p>
                <p className="text-sm text-white font-semibold">{chainId}</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-8">
        {/* Status Banner */}
        <div className="bg-slate-800 border border-slate-700 rounded-xl p-4 mb-8">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <div className="flex items-center space-x-2">
                <div className={`w-2 h-2 rounded-full ${fhevmStatus === 'ready' ? 'bg-green-500' : 'bg-yellow-500'} animate-pulse`}></div>
                <span className="text-sm text-slate-300">FHEVM Status:</span>
                <span className="text-sm font-semibold text-white capitalize">{fhevmStatus}</span>
              </div>
              {contractAddress && (
                <div className="flex items-center space-x-2">
                  <span className="text-sm text-slate-400">Contract:</span>
                  <code className="text-xs text-blue-400 bg-slate-900 px-2 py-1 rounded">{contractAddress.slice(0, 10)}...{contractAddress.slice(-8)}</code>
                </div>
              )}
            </div>
            {fhevmError && (
              <div className="text-sm text-red-400">Error: {fhevmError.message}</div>
            )}
          </div>
        </div>

        {isDeployed ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {/* Left Column - Create Proposal */}
            <div className="space-y-8">
              <div className="bg-slate-800 border border-slate-700 rounded-xl overflow-hidden">
                <div className="bg-blue-600 px-6 py-4">
                  <h2 className="text-xl font-bold text-white flex items-center">
                    <svg className="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                    </svg>
                    Create New Proposal
                  </h2>
                </div>
                <div className="p-6 space-y-5">
                  <div>
                    <label className="block text-sm font-semibold text-slate-300 mb-2">Proposal Title</label>
                    <input
                      type="text"
                      value={proposalTitle}
                      onChange={(e) => setProposalTitle(e.target.value)}
                      className="w-full px-4 py-3 bg-slate-900 text-white border border-slate-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      placeholder="Enter a clear and concise title"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-slate-300 mb-2">Description</label>
                    <textarea
                      value={proposalDescription}
                      onChange={(e) => setProposalDescription(e.target.value)}
                      className="w-full px-4 py-3 bg-slate-900 text-white border border-slate-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none"
                      rows={4}
                      placeholder="Provide detailed information about your proposal"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-semibold text-slate-300 mb-2">Start Time</label>
                      <input
                        type="datetime-local"
                        value={startTime}
                        onChange={(e) => setStartTime(e.target.value)}
                        className="w-full px-4 py-3 bg-slate-900 text-white border border-slate-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-slate-300 mb-2">End Time</label>
                      <input
                        type="datetime-local"
                        value={endTime}
                        onChange={(e) => setEndTime(e.target.value)}
                        className="w-full px-4 py-3 bg-slate-900 text-white border border-slate-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-slate-300 mb-2">Vote Modification Limit</label>
                    <input
                      type="number"
                      value={maxModifications}
                      onChange={(e) => setMaxModifications(e.target.value)}
                      className="w-full px-4 py-3 bg-slate-900 text-white border border-slate-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      min="0"
                      placeholder="Maximum times a voter can change their vote"
                    />
                  </div>
                  <button
                    onClick={handleCreateProposal}
                    disabled={votingLoading}
                    className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-slate-700 disabled:text-slate-500 text-white font-semibold py-3 px-6 rounded-lg transition-colors duration-200 flex items-center justify-center"
                  >
                    {votingLoading ? (
                      <>
                        <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                        </svg>
                        Creating Proposal...
                      </>
                    ) : (
                      <>
                        <svg className="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                        </svg>
                        Create Proposal
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Right Column - Vote and Results */}
            <div className="space-y-8">
              {/* Cast Vote Section */}
              <div className="bg-slate-800 border border-slate-700 rounded-xl overflow-hidden">
                <div className="bg-green-600 px-6 py-4">
                  <h2 className="text-xl font-bold text-white flex items-center">
                    <svg className="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    Cast Your Vote
                  </h2>
                </div>
                <div className="p-6 space-y-5">
                  <div>
                    <label className="block text-sm font-semibold text-slate-300 mb-2">Proposal ID</label>
                    <input
                      type="number"
                      value={selectedProposalId ?? ""}
                      onChange={(e) => handleProposalIdChange(e.target.value)}
                      className="w-full px-4 py-3 bg-slate-900 text-white border border-slate-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-green-500 focus:border-transparent"
                      placeholder="Enter proposal ID (starting from 0)"
                      min="0"
                    />
                  </div>
                  
                  {/* Proposal Information Display */}
                  {proposalInfo && (
                    <div className="bg-slate-900 border border-slate-600 rounded-lg p-4 space-y-3">
                      <div className="flex items-start space-x-2">
                        <svg className="w-5 h-5 text-green-400 flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                        </svg>
                        <div className="flex-1">
                          <h3 className="text-sm font-semibold text-green-400 mb-1">Proposal Found</h3>
                          <p className="text-base font-bold text-white mb-2">{proposalInfo.title}</p>
                          <p className="text-sm text-slate-300 leading-relaxed mb-3">{proposalInfo.description}</p>
                          <div className="flex items-center space-x-2 pt-2 border-t border-slate-700">
                            <svg className="w-4 h-4 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                            </svg>
                            <span className="text-xs text-slate-400">Max Modifications:</span>
                            <span className="text-sm font-semibold text-blue-400">{proposalInfo.maxModifications}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Proposal Not Found Error */}
                  {proposalSearchError && (
                    <div className="bg-red-900 border border-red-700 rounded-lg p-4 flex items-start space-x-2">
                      <svg className="w-5 h-5 text-red-400 flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      <p className="text-sm text-red-300">{proposalSearchError}</p>
                    </div>
                  )}
                  <div>
                    <label className="block text-sm font-semibold text-slate-300 mb-2">Your Vote</label>
                    <div className="grid grid-cols-3 gap-3">
                      <button
                        onClick={() => setVoteOption("yes")}
                        className={`py-3 px-4 rounded-lg font-semibold transition-all duration-200 ${
                          voteOption === "yes"
                            ? "bg-green-600 text-white border-2 border-green-400"
                            : "bg-slate-900 text-slate-300 border border-slate-600 hover:border-green-500"
                        }`}
                      >
                        ✓ Yes
                      </button>
                      <button
                        onClick={() => setVoteOption("no")}
                        className={`py-3 px-4 rounded-lg font-semibold transition-all duration-200 ${
                          voteOption === "no"
                            ? "bg-red-600 text-white border-2 border-red-400"
                            : "bg-slate-900 text-slate-300 border border-slate-600 hover:border-red-500"
                        }`}
                      >
                        ✗ No
                      </button>
                      <button
                        onClick={() => setVoteOption("abstain")}
                        className={`py-3 px-4 rounded-lg font-semibold transition-all duration-200 ${
                          voteOption === "abstain"
                            ? "bg-gray-600 text-white border-2 border-gray-400"
                            : "bg-slate-900 text-slate-300 border border-slate-600 hover:border-gray-500"
                        }`}
                      >
                        — Abstain
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      onClick={handleCastVote}
                      disabled={votingLoading || selectedProposalId === null}
                      className="bg-green-600 hover:bg-green-700 disabled:bg-slate-700 disabled:text-slate-500 text-white font-semibold py-3 px-4 rounded-lg transition-colors duration-200"
                    >
                      {votingLoading ? "Processing..." : "Submit Vote"}
                    </button>
                    <button
                      onClick={handleDecryptVotes}
                      disabled={votingLoading || selectedProposalId === null}
                      className="bg-purple-600 hover:bg-purple-700 disabled:bg-slate-700 disabled:text-slate-500 text-white font-semibold py-3 px-4 rounded-lg transition-colors duration-200"
                    >
                      {votingLoading ? "Decrypting..." : "View Results"}
                    </button>
                  </div>
                </div>
              </div>

              {/* Vote Results Section */}
              {voteCounts && (
                <div className="bg-slate-800 border border-slate-700 rounded-xl overflow-hidden">
                  <div className="bg-purple-600 px-6 py-4">
                    <h2 className="text-xl font-bold text-white flex items-center">
                      <svg className="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                      </svg>
                      Results for Proposal #{selectedProposalId}
                    </h2>
                  </div>
                  <div className="p-6">
                    <div className="grid grid-cols-2 gap-4">
                      <div className="bg-green-900 border border-green-700 p-5 rounded-lg">
                        <p className="text-sm text-green-300 font-semibold mb-1">Yes Votes</p>
                        <p className="text-3xl font-bold text-green-400">{voteCounts.yesVotes?.toString() || "0"}</p>
                      </div>
                      <div className="bg-red-900 border border-red-700 p-5 rounded-lg">
                        <p className="text-sm text-red-300 font-semibold mb-1">No Votes</p>
                        <p className="text-3xl font-bold text-red-400">{voteCounts.noVotes?.toString() || "0"}</p>
                      </div>
                      <div className="bg-blue-900 border border-blue-700 p-5 rounded-lg">
                        <p className="text-sm text-blue-300 font-semibold mb-1">Total Votes</p>
                        <p className="text-3xl font-bold text-blue-400">{voteCounts.totalVotes?.toString() || "0"}</p>
                      </div>
                      <div className="bg-slate-700 border border-slate-600 p-5 rounded-lg">
                        <p className="text-sm text-slate-300 font-semibold mb-1">Weighted Total</p>
                        <p className="text-3xl font-bold text-slate-200">{voteCounts.totalWeightedVotes?.toString() || "0"}</p>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="bg-slate-800 border border-slate-700 rounded-xl p-8 text-center">
            <div className="inline-block p-4 bg-yellow-900 rounded-full mb-4">
              <svg className="w-12 h-12 text-yellow-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </div>
            <h2 className="text-2xl font-bold text-white mb-3">Contract Not Deployed</h2>
            <p className="text-slate-400 mb-6">
              No contract found on the current network (Chain ID: {chainId})
            </p>
            <div className="bg-slate-900 border border-slate-700 rounded-lg p-6 text-left max-w-2xl mx-auto">
              <p className="text-sm font-semibold text-slate-300 mb-3">Please ensure:</p>
              <ul className="space-y-2 text-sm text-slate-400">
                <li className="flex items-start">
                  <svg className="w-5 h-5 text-blue-500 mr-2 flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                  The contract has been deployed to the current network
                </li>
                <li className="flex items-start">
                  <svg className="w-5 h-5 text-blue-500 mr-2 flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                  You have run <code className="bg-slate-800 text-blue-400 px-2 py-1 rounded mx-1">npm run genabi</code> to generate the address file
                </li>
                <li className="flex items-start">
                  <svg className="w-5 h-5 text-blue-500 mr-2 flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                  Your connected chain ID matches the deployment network
                </li>
              </ul>
            </div>
          </div>
        )}

        {/* Messages */}
        {(message || votingMessage) && (
          <div className="mt-8 bg-blue-900 border border-blue-700 rounded-xl p-4 flex items-start space-x-3">
            <svg className="w-6 h-6 text-blue-400 flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <p className="text-blue-100 text-sm">{message || votingMessage}</p>
          </div>
        )}
      </div>
    </div>
  );
}

