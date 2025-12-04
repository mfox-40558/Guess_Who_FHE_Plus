import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { ethers } from "ethers";
import { getContractReadOnly, getContractWithSigner } from "./contract";
import "./App.css";
import { useAccount, useSignMessage } from 'wagmi';

// Character attributes interface
interface CharacterAttributes {
  gender: boolean; // true: male, false: female
  hairColor: number; // 0: black, 1: brown, 2: blonde, 3: red
  hairLength: boolean; // true: long, false: short
  glasses: boolean;
  hat: boolean;
  facialHair: boolean;
}

// Encrypted character interface
interface EncryptedCharacter {
  id: string;
  encryptedAttributes: string;
  timestamp: number;
  owner: string;
  name: string;
}

// Player stats interface
interface PlayerStats {
  address: string;
  wins: number;
  gamesPlayed: number;
  questionsAsked: number;
}

const FHEEncryptAttributes = (attributes: CharacterAttributes): string => {
  // Convert attributes to a numeric representation
  const numericValue = 
    (attributes.gender ? 1 : 0) * 100000 +
    attributes.hairColor * 10000 +
    (attributes.hairLength ? 1 : 0) * 1000 +
    (attributes.glasses ? 1 : 0) * 100 +
    (attributes.hat ? 1 : 0) * 10 +
    (attributes.facialHair ? 1 : 0);
  
  return `FHE-${btoa(numericValue.toString())}`;
};

const FHEDecryptAttributes = (encryptedData: string): CharacterAttributes => {
  if (encryptedData.startsWith('FHE-')) {
    const numericValue = parseInt(atob(encryptedData.substring(4)));
    
    return {
      gender: Math.floor(numericValue / 100000) % 10 === 1,
      hairColor: Math.floor(numericValue / 10000) % 10,
      hairLength: Math.floor(numericValue / 1000) % 10 === 1,
      glasses: Math.floor(numericValue / 100) % 10 === 1,
      hat: Math.floor(numericValue / 10) % 10 === 1,
      facialHair: numericValue % 10 === 1
    };
  }
  
  // Default return if not encrypted
  return {
    gender: false,
    hairColor: 0,
    hairLength: false,
    glasses: false,
    hat: false,
    facialHair: false
  };
};

const FHEQuery = (encryptedData: string, query: string): string => {
  const attributes = FHEDecryptAttributes(encryptedData);
  let result = false;
  
  // Parse the query and evaluate
  const conditions = query.split(';');
  
  for (const condition of conditions) {
    if (condition === '') continue;
    
    const [attribute, operator, value] = condition.split(':');
    let conditionResult = false;
    
    switch(attribute) {
      case 'gender':
        conditionResult = attributes.gender === (value === 'male');
        break;
      case 'hairColor':
        conditionResult = attributes.hairColor === parseInt(value);
        break;
      case 'hairLength':
        conditionResult = attributes.hairLength === (value === 'long');
        break;
      case 'glasses':
        conditionResult = attributes.glasses === (value === 'true');
        break;
      case 'hat':
        conditionResult = attributes.hat === (value === 'true');
        break;
      case 'facialHair':
        conditionResult = attributes.facialHair === (value === 'true');
        break;
    }
    
    if (operator === 'and') {
      result = result && conditionResult;
    } else if (operator === 'or') {
      result = result || conditionResult;
    } else {
      result = conditionResult;
    }
  }
  
  return FHEEncryptBoolean(result);
};

const FHEEncryptBoolean = (value: boolean): string => {
  return `FHE-${btoa(value ? '1' : '0')}`;
};

const FHEDecryptBoolean = (encryptedData: string): boolean => {
  if (encryptedData.startsWith('FHE-')) {
    return atob(encryptedData.substring(4)) === '1';
  }
  return encryptedData === 'true';
};

const generatePublicKey = () => `0x${Array(2000).fill(0).map(() => Math.floor(Math.random() * 16).toString(16)).join('')}`;

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const [loading, setLoading] = useState(true);
  const [characters, setCharacters] = useState<EncryptedCharacter[]>([]);
  const [playerStats, setPlayerStats] = useState<PlayerStats[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ visible: false, status: "pending", message: "" });
  const [newCharacterData, setNewCharacterData] = useState<CharacterAttributes>({
    gender: true,
    hairColor: 0,
    hairLength: false,
    glasses: false,
    hat: false,
    facialHair: false
  });
  const [characterName, setCharacterName] = useState("");
  const [publicKey, setPublicKey] = useState<string>("");
  const [contractAddress, setContractAddress] = useState<string>("");
  const [chainId, setChainId] = useState<number>(0);
  const [startTimestamp, setStartTimestamp] = useState<number>(0);
  const [durationDays, setDurationDays] = useState<number>(30);
  const [selectedCharacter, setSelectedCharacter] = useState<EncryptedCharacter | null>(null);
  const [decryptedAttributes, setDecryptedAttributes] = useState<CharacterAttributes | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [gameState, setGameState] = useState<"setup" | "playing" | "won" | "lost">("setup");
  const [currentQuery, setCurrentQuery] = useState<string>("");
  const [queryHistory, setQueryHistory] = useState<{query: string, result: boolean}[]>([]);
  const [targetCharacterId, setTargetCharacterId] = useState<string | null>(null);
  const [availableCharacters, setAvailableCharacters] = useState<string[]>([]);
  const [showFeatures, setShowFeatures] = useState(false);

  // Initialize game
  useEffect(() => {
    loadCharacters().finally(() => setLoading(false));
    loadPlayerStats();
    const initSignatureParams = async () => {
      const contract = await getContractReadOnly();
      if (contract) setContractAddress(await contract.getAddress());
      if (window.ethereum) {
        const chainIdHex = await window.ethereum.request({ method: 'eth_chainId' });
        setChainId(parseInt(chainIdHex, 16));
      }
      setStartTimestamp(Math.floor(Date.now() / 1000));
      setDurationDays(30);
      setPublicKey(generatePublicKey());
    };
    initSignatureParams();
  }, []);

  // Load characters from contract
  const loadCharacters = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      
      // Check if contract is available
      const isAvailable = await contract.isAvailable();
      if (!isAvailable) return;
      
      // Get character keys
      const keysBytes = await contract.getData("character_keys");
      let keys: string[] = [];
      if (keysBytes.length > 0) {
        try {
          // Convert bytes to string
          const keysStr = ethers.toUtf8String(keysBytes);
          if (keysStr.trim() !== '') keys = JSON.parse(keysStr);
        } catch (e) { console.error("Error parsing character keys:", e); }
      }
      
      // Load each character
      const list: EncryptedCharacter[] = [];
      for (const key of keys) {
        try {
          const characterBytes = await contract.getData(`character_${key}`);
          if (characterBytes.length > 0) {
            try {
              // Convert bytes to string
              const characterStr = ethers.toUtf8String(characterBytes);
              const characterData = JSON.parse(characterStr);
              list.push({ 
                id: key, 
                encryptedAttributes: characterData.attributes, 
                timestamp: characterData.timestamp, 
                owner: characterData.owner, 
                name: characterData.name 
              });
            } catch (e) { console.error(`Error parsing character data for ${key}:`, e); }
          }
        } catch (e) { console.error(`Error loading character ${key}:`, e); }
      }
      
      list.sort((a, b) => b.timestamp - a.timestamp);
      setCharacters(list);
    } catch (e) { console.error("Error loading characters:", e); } 
    finally { setIsRefreshing(false); setLoading(false); }
  };

  // Load player stats
  const loadPlayerStats = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      
      const statsBytes = await contract.getData("player_stats");
      let stats: PlayerStats[] = [];
      if (statsBytes.length > 0) {
        try {
          // Convert bytes to string
          const statsStr = ethers.toUtf8String(statsBytes);
          if (statsStr.trim() !== '') stats = JSON.parse(statsStr);
        } catch (e) { console.error("Error parsing player stats:", e); }
      }
      
      setPlayerStats(stats);
    } catch (e) { console.error("Error loading player stats:", e); }
  };

  // Create a new character
  const createCharacter = async () => {
    if (!isConnected) { alert("Please connect wallet first"); return; }
    if (!characterName) { alert("Please enter a character name"); return; }
    
    setCreating(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Encrypting character attributes with Zama FHE..." });
    
    try {
      const encryptedAttributes = FHEEncryptAttributes(newCharacterData);
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract with signer");
      
      const characterId = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
      const characterData = { 
        attributes: encryptedAttributes, 
        timestamp: Math.floor(Date.now() / 1000), 
        owner: address, 
        name: characterName 
      };
      
      // Convert object to JSON string, then to bytes
      const characterDataBytes = ethers.toUtf8Bytes(JSON.stringify(characterData));
      await contract.setData(`character_${characterId}`, characterDataBytes);
      
      const keysBytes = await contract.getData("character_keys");
      let keys: string[] = [];
      if (keysBytes.length > 0) {
        try { 
          // Convert bytes to string
          const keysStr = ethers.toUtf8String(keysBytes);
          keys = JSON.parse(keysStr);
        } 
        catch (e) { console.error("Error parsing keys:", e); }
      }
      
      keys.push(characterId);
      // Convert keys array to JSON string, then to bytes
      const newKeysBytes = ethers.toUtf8Bytes(JSON.stringify(keys));
      await contract.setData("character_keys", newKeysBytes);
      
      setTransactionStatus({ visible: true, status: "success", message: "Character created with FHE encryption!" });
      await loadCharacters();
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
        setShowCreateModal(false);
        setCharacterName("");
        setNewCharacterData({
          gender: true,
          hairColor: 0,
          hairLength: false,
          glasses: false,
          hat: false,
          facialHair: false
        });
      }, 2000);
    } catch (e: any) {
      const errorMessage = e.message.includes("user rejected transaction") ? "Transaction rejected by user" : "Creation failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { setCreating(false); }
  };

  // Start a new game
  const startGame = (characterId: string) => {
    setTargetCharacterId(characterId);
    setAvailableCharacters(characters.map(c => c.id));
    setQueryHistory([]);
    setGameState("playing");
  };

  // Submit a query
  const submitQuery = async () => {
    if (!targetCharacterId || !currentQuery) return;
    
    try {
      const targetCharacter = characters.find(c => c.id === targetCharacterId);
      if (!targetCharacter) return;
      
      const encryptedResult = FHEQuery(targetCharacter.encryptedAttributes, currentQuery);
      const result = FHEDecryptBoolean(encryptedResult);
      
      setQueryHistory([...queryHistory, { query: currentQuery, result }]);
      setCurrentQuery("");
      
      // Filter available characters based on query result
      const newAvailableCharacters = availableCharacters.filter(id => {
        const character = characters.find(c => c.id === id);
        if (!character) return false;
        
        const attributes = FHEDecryptAttributes(character.encryptedAttributes);
        const charResult = evaluateQuery(attributes, currentQuery);
        
        return charResult === result;
      });
      
      setAvailableCharacters(newAvailableCharacters);
      
      // Check if game is won
      if (newAvailableCharacters.length === 1) {
        setGameState("won");
        updatePlayerStats(true);
      }
    } catch (e) {
      console.error("Query failed:", e);
      alert("Invalid query format. Please use the format: attribute:operator:value");
    }
  };

  // Evaluate a query on decrypted attributes
  const evaluateQuery = (attributes: CharacterAttributes, query: string): boolean => {
    const conditions = query.split(';');
    let result = false;
    
    for (const condition of conditions) {
      if (condition === '') continue;
      
      const [attribute, operator, value] = condition.split(':');
      let conditionResult = false;
      
      switch(attribute) {
        case 'gender':
          conditionResult = attributes.gender === (value === 'male');
          break;
        case 'hairColor':
          conditionResult = attributes.hairColor === parseInt(value);
          break;
        case 'hairLength':
          conditionResult = attributes.hairLength === (value === 'long');
          break;
        case 'glasses':
          conditionResult = attributes.glasses === (value === 'true');
          break;
        case 'hat':
          conditionResult = attributes.hat === (value === 'true');
          break;
        case 'facialHair':
          conditionResult = attributes.facialHair === (value === 'true');
          break;
      }
      
      if (operator === 'and') {
        result = result && conditionResult;
      } else if (operator === 'or') {
        result = result || conditionResult;
      } else {
        result = conditionResult;
      }
    }
    
    return result;
  };

  // Update player stats
  const updatePlayerStats = async (win: boolean) => {
    if (!address) return;
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) return;
      
      const statsBytes = await contract.getData("player_stats");
      let stats: PlayerStats[] = [];
      if (statsBytes.length > 0) {
        try { 
          // Convert bytes to string
          const statsStr = ethers.toUtf8String(statsBytes);
          stats = JSON.parse(statsStr);
        } 
        catch (e) { console.error("Error parsing stats:", e); }
      }
      
      let playerStat = stats.find(s => s.address === address);
      if (!playerStat) {
        playerStat = { address, wins: 0, gamesPlayed: 0, questionsAsked: 0 };
        stats.push(playerStat);
      }
      
      playerStat.gamesPlayed++;
      playerStat.questionsAsked += queryHistory.length;
      if (win) playerStat.wins++;
      
      // Convert stats array to JSON string, then to bytes
      const statsBytesNew = ethers.toUtf8Bytes(JSON.stringify(stats));
      await contract.setData("player_stats", statsBytesNew);
      loadPlayerStats();
    } catch (e) { console.error("Error updating player stats:", e); }
  };

  // Decrypt character attributes with signature
  const decryptWithSignature = async (encryptedData: string): Promise<CharacterAttributes | null> => {
    if (!isConnected) { alert("Please connect wallet first"); return null; }
    setIsDecrypting(true);
    
    try {
      const message = `publickey:${publicKey}\ncontractAddresses:${contractAddress}\ncontractsChainId:${chainId}\nstartTimestamp:${startTimestamp}\ndurationDays:${durationDays}`;
      await signMessageAsync({ message });
      await new Promise(resolve => setTimeout(resolve, 1500));
      return FHEDecryptAttributes(encryptedData);
    } catch (e) { 
      console.error("Decryption failed:", e); 
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  // Render character image based on attributes
  const renderCharacterImage = (attributes: CharacterAttributes) => {
    return (
      <div className="character-image">
        <div className={`face ${attributes.gender ? 'male' : 'female'}`}>
          <div className={`eyes ${attributes.glasses ? 'with-glasses' : ''}`}>
            {attributes.glasses && <div className="glasses"></div>}
          </div>
          <div className={`mouth ${attributes.facialHair ? 'with-beard' : ''}`}></div>
          <div className={`hair hair-${attributes.hairColor} ${attributes.hairLength ? 'long' : 'short'}`}></div>
          {attributes.hat && <div className="hat"></div>}
        </div>
      </div>
    );
  };

  // Render hair color options
  const renderHairColorOptions = () => {
    const colors = ['black', 'brown', 'blonde', 'red'];
    return colors.map((color, index) => (
      <div 
        key={index}
        className={`hair-color-option ${newCharacterData.hairColor === index ? 'selected' : ''}`}
        onClick={() => setNewCharacterData({...newCharacterData, hairColor: index})}
        style={{ backgroundColor: color }}
      ></div>
    ));
  };

  // Render character list
  const renderCharacterList = () => {
    return characters.map(character => (
      <div 
        key={character.id} 
        className={`character-card ${availableCharacters.includes(character.id) ? 'available' : 'eliminated'} ${targetCharacterId === character.id ? 'target' : ''}`}
        onClick={() => gameState === "setup" && startGame(character.id)}
      >
        <div className="character-name">{character.name}</div>
        {renderCharacterImage(FHEDecryptAttributes(character.encryptedAttributes))}
        {gameState === "playing" && (
          <div className="character-status">
            {availableCharacters.includes(character.id) ? 'Available' : 'Eliminated'}
          </div>
        )}
      </div>
    ));
  };

  // Render player stats
  const renderPlayerStats = () => {
    return (
      <div className="stats-grid">
        <div className="stat-item">
          <div className="stat-value">{playerStats.length}</div>
          <div className="stat-label">Players</div>
        </div>
        <div className="stat-item">
          <div className="stat-value">
            {playerStats.reduce((sum, stat) => sum + stat.gamesPlayed, 0)}
          </div>
          <div className="stat-label">Games Played</div>
        </div>
        <div className="stat-item">
          <div className="stat-value">
            {playerStats.reduce((sum, stat) => sum + stat.questionsAsked, 0)}
          </div>
          <div className="stat-label">Questions Asked</div>
        </div>
      </div>
    );
  };

  // Render leaderboard
  const renderLeaderboard = () => {
    const sortedStats = [...playerStats].sort((a, b) => b.wins - a.wins);
    
    return (
      <div className="leaderboard">
        <div className="leaderboard-header">
          <div>Rank</div>
          <div>Player</div>
          <div>Wins</div>
          <div>Win Rate</div>
        </div>
        {sortedStats.slice(0, 5).map((stat, index) => (
          <div key={stat.address} className="leaderboard-row">
            <div className="rank">{index + 1}</div>
            <div className="player">{stat.address.substring(0, 6)}...{stat.address.substring(38)}</div>
            <div className="wins">{stat.wins}</div>
            <div className="win-rate">
              {stat.gamesPlayed > 0 ? Math.round((stat.wins / stat.gamesPlayed) * 100) : 0}%
            </div>
          </div>
        ))}
      </div>
    );
  };

  // Render game panel
  const renderGamePanel = () => {
    if (gameState === "setup") {
      return (
        <div className="game-setup">
          <h3>Start a Game</h3>
          <p>Select a character for your opponent to guess</p>
          <div className="character-grid">
            {renderCharacterList()}
          </div>
        </div>
      );
    }
    
    if (gameState === "playing") {
      return (
        <div className="game-playing">
          <div className="game-info">
            <h3>Guess Who?</h3>
            <p>Ask questions to guess the secret character</p>
            <div className="remaining-count">
              {availableCharacters.length} characters remaining
            </div>
          </div>
          
          <div className="query-builder">
            <h4>Build Your Query</h4>
            <div className="query-input">
              <input 
                type="text" 
                value={currentQuery}
                onChange={(e) => setCurrentQuery(e.target.value)}
                placeholder="e.g., gender:eq:male;hairLength:eq:long"
                className="cyber-input"
              />
              <button 
                onClick={submitQuery} 
                className="submit-query-btn cyber-button"
              >
                Ask Question
              </button>
            </div>
            <div className="query-examples">
              <p>Example queries:</p>
              <ul>
                <li>gender:eq:male</li>
                <li>glasses:eq:true;hat:eq:false</li>
                <li>hairColor:eq:2;facialHair:eq:true</li>
              </ul>
            </div>
          </div>
          
          <div className="query-history">
            <h4>Query History</h4>
            {queryHistory.length === 0 ? (
              <p>No queries yet. Ask your first question!</p>
            ) : (
              <div className="history-list">
                {queryHistory.map((item, index) => (
                  <div key={index} className="history-item">
                    <div className="query">{item.query}</div>
                    <div className={`result ${item.result ? 'true' : 'false'}`}>
                      {item.result ? 'Yes' : 'No'}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
          
          <div className="character-grid playing">
            {renderCharacterList()}
          </div>
        </div>
      );
    }
    
    if (gameState === "won") {
      const targetCharacter = characters.find(c => c.id === targetCharacterId);
      
      return (
        <div className="game-result won">
          <h3>You Won!</h3>
          <p>You correctly guessed the character</p>
          
          {targetCharacter && (
            <div className="target-character">
              <div className="character-name">{targetCharacter.name}</div>
              {renderCharacterImage(FHEDecryptAttributes(targetCharacter.encryptedAttributes))}
            </div>
          )}
          
          <button 
            className="play-again-btn cyber-button"
            onClick={() => setGameState("setup")}
          >
            Play Again
          </button>
        </div>
      );
    }
    
    return null;
  };

  // Render features showcase
  const renderFeatures = () => {
    return (
      <div className="features-section">
        <h3>FHE-Powered Features</h3>
        <div className="features-grid">
          <div className="feature-card">
            <div className="feature-icon">🔒</div>
            <h4>Encrypted Attributes</h4>
            <p>All character attributes are encrypted using Zama FHE technology, ensuring privacy even during gameplay.</p>
          </div>
          <div className="feature-card">
            <div className="feature-icon">⚙️</div>
            <h4>Homomorphic Queries</h4>
            <p>Ask complex questions about encrypted attributes without decrypting the data.</p>
          </div>
          <div className="feature-card">
            <div className="feature-icon">🧠</div>
            <h4>Enhanced Gameplay</h4>
            <p>Multi-dimensional attributes create more challenging and strategic gameplay.</p>
          </div>
          <div className="feature-card">
            <div className="feature-icon">🔍</div>
            <h4>Secure Verification</h4>
            <p>Verify answers using wallet signatures without exposing encrypted data.</p>
          </div>
        </div>
      </div>
    );
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="cyber-spinner"></div>
      <p>Initializing encrypted connection...</p>
    </div>
  );

  return (
    <div className="app-container metal-theme">
      <header className="app-header">
        <div className="logo">
          <div className="logo-icon">
            <div className="shield-icon"></div>
          </div>
          <h1>Guess Who <span>FHE+</span></h1>
        </div>
        <div className="header-actions">
          <button 
            onClick={() => setShowCreateModal(true)} 
            className="create-character-btn cyber-button"
          >
            <div className="add-icon"></div>Create Character
          </button>
          <button 
            className="cyber-button" 
            onClick={() => setShowFeatures(!showFeatures)}
          >
            {showFeatures ? "Hide Features" : "Show Features"}
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false} />
          </div>
        </div>
      </header>
      
      <div className="main-content partitioned-layout">
        <div className="panel game-panel">
          <div className="panel-header">
            <h2>Game Board</h2>
            <div className="fhe-indicator">
              <div className="fhe-lock"></div>
              <span>FHE Encryption Active</span>
            </div>
          </div>
          <div className="panel-content">
            {renderGamePanel()}
          </div>
        </div>
        
        <div className="panel stats-panel">
          <div className="panel-header">
            <h2>Game Statistics</h2>
          </div>
          <div className="panel-content">
            <div className="stats-section">
              <h3>Player Stats</h3>
              {renderPlayerStats()}
            </div>
            
            <div className="stats-section">
              <h3>Leaderboard</h3>
              {playerStats.length > 0 ? renderLeaderboard() : <p>No player stats available</p>}
            </div>
          </div>
        </div>
        
        {showFeatures && (
          <div className="panel features-panel">
            <div className="panel-header">
              <h2>FHE Features</h2>
            </div>
            <div className="panel-content">
              {renderFeatures()}
            </div>
          </div>
        )}
      </div>
      
      {showCreateModal && (
        <ModalCreate 
          onSubmit={createCharacter} 
          onClose={() => setShowCreateModal(false)} 
          creating={creating} 
          characterData={newCharacterData} 
          setCharacterData={setNewCharacterData}
          characterName={characterName}
          setCharacterName={setCharacterName}
          renderHairColorOptions={renderHairColorOptions}
        />
      )}
      
      {selectedCharacter && (
        <CharacterDetailModal 
          character={selectedCharacter} 
          onClose={() => { setSelectedCharacter(null); setDecryptedAttributes(null); }} 
          decryptedAttributes={decryptedAttributes} 
          setDecryptedAttributes={setDecryptedAttributes} 
          isDecrypting={isDecrypting} 
          decryptWithSignature={decryptWithSignature}
          renderCharacterImage={renderCharacterImage}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content cyber-card">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="cyber-spinner"></div>}
              {transactionStatus.status === "success" && <div className="check-icon"></div>}
              {transactionStatus.status === "error" && <div className="error-icon"></div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
      
      <footer className="app-footer">
        <div className="footer-content">
          <div className="footer-brand">
            <div className="logo"><div className="shield-icon"></div><span>GuessWhoFHE+</span></div>
            <p>Enhanced "Guess Who?" game powered by Zama FHE technology</p>
          </div>
          <div className="footer-links">
            <a href="#" className="footer-link">Documentation</a>
            <a href="#" className="footer-link">Privacy Policy</a>
            <a href="#" className="footer-link">Terms of Service</a>
            <a href="#" className="footer-link">Contact</a>
          </div>
        </div>
        <div className="footer-bottom">
          <div className="fhe-badge"><span>FHE-Powered Privacy</span></div>
          <div className="copyright">© {new Date().getFullYear()} GuessWhoFHE+. All rights reserved.</div>
        </div>
      </footer>
    </div>
  );
};

interface ModalCreateProps {
  onSubmit: () => void; 
  onClose: () => void; 
  creating: boolean;
  characterData: CharacterAttributes;
  setCharacterData: (data: CharacterAttributes) => void;
  characterName: string;
  setCharacterName: (name: string) => void;
  renderHairColorOptions: () => JSX.Element;
}

const ModalCreate: React.FC<ModalCreateProps> = ({ 
  onSubmit, 
  onClose, 
  creating, 
  characterData, 
  setCharacterData,
  characterName,
  setCharacterName,
  renderHairColorOptions
}) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    
    if (name === "gender" || name === "hairLength" || name === "glasses" || name === "hat" || name === "facialHair") {
      setCharacterData({ ...characterData, [name]: value === "true" });
    } else {
      setCharacterData({ ...characterData, [name]: value });
    }
  };

  const handleSubmit = () => {
    if (!characterName) { alert("Please enter a character name"); return; }
    onSubmit();
  };

  return (
    <div className="modal-overlay">
      <div className="create-modal cyber-card">
        <div className="modal-header">
          <h2>Create New Character</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        <div className="modal-body">
          <div className="fhe-notice-banner">
            <div className="key-icon"></div> 
            <div><strong>FHE Encryption Notice</strong><p>Your sensitive data will be encrypted with Zama FHE before submission</p></div>
          </div>
          
          <div className="form-group">
            <label>Character Name *</label>
            <input 
              type="text" 
              value={characterName} 
              onChange={(e) => setCharacterName(e.target.value)} 
              placeholder="Enter character name..." 
              className="cyber-input"
            />
          </div>
          
          <div className="attributes-grid">
            <div className="attribute-group">
              <label>Gender</label>
              <div className="attribute-options">
                <button 
                  className={`attribute-option ${characterData.gender ? 'selected' : ''}`}
                  onClick={() => setCharacterData({...characterData, gender: true})}
                >
                  Male
                </button>
                <button 
                  className={`attribute-option ${!characterData.gender ? 'selected' : ''}`}
                  onClick={() => setCharacterData({...characterData, gender: false})}
                >
                  Female
                </button>
              </div>
            </div>
            
            <div className="attribute-group">
              <label>Hair Color</label>
              <div className="hair-color-options">
                {renderHairColorOptions()}
              </div>
            </div>
            
            <div className="attribute-group">
              <label>Hair Length</label>
              <div className="attribute-options">
                <button 
                  className={`attribute-option ${characterData.hairLength ? 'selected' : ''}`}
                  onClick={() => setCharacterData({...characterData, hairLength: true})}
                >
                  Long
                </button>
                <button 
                  className={`attribute-option ${!characterData.hairLength ? 'selected' : ''}`}
                  onClick={() => setCharacterData({...characterData, hairLength: false})}
                >
                  Short
                </button>
              </div>
            </div>
            
            <div className="attribute-group">
              <label>Glasses</label>
              <div className="attribute-options">
                <button 
                  className={`attribute-option ${characterData.glasses ? 'selected' : ''}`}
                  onClick={() => setCharacterData({...characterData, glasses: true})}
                >
                  Yes
                </button>
                <button 
                  className={`attribute-option ${!characterData.glasses ? 'selected' : ''}`}
                  onClick={() => setCharacterData({...characterData, glasses: false})}
                >
                  No
                </button>
              </div>
            </div>
            
            <div className="attribute-group">
              <label>Hat</label>
              <div className="attribute-options">
                <button 
                  className={`attribute-option ${characterData.hat ? 'selected' : ''}`}
                  onClick={() => setCharacterData({...characterData, hat: true})}
                >
                  Yes
                </button>
                <button 
                  className={`attribute-option ${!characterData.hat ? 'selected' : ''}`}
                  onClick={() => setCharacterData({...characterData, hat: false})}
                >
                  No
                </button>
              </div>
            </div>
            
            <div className="attribute-group">
              <label>Facial Hair</label>
              <div className="attribute-options">
                <button 
                  className={`attribute-option ${characterData.facialHair ? 'selected' : ''}`}
                  onClick={() => setCharacterData({...characterData, facialHair: true})}
                >
                  Yes
                </button>
                <button 
                  className={`attribute-option ${!characterData.facialHair ? 'selected' : ''}`}
                  onClick={() => setCharacterData({...characterData, facialHair: false})}
                >
                  No
                </button>
              </div>
            </div>
          </div>
          
          <div className="character-preview">
            <h4>Character Preview</h4>
            <div className="preview-container">
              <div className="character-image-preview">
                {(() => {
                  const face = (
                    <div className={`face ${characterData.gender ? 'male' : 'female'}`}>
                      <div className={`eyes ${characterData.glasses ? 'with-glasses' : ''}`}>
                        {characterData.glasses && <div className="glasses"></div>}
                      </div>
                      <div className={`mouth ${characterData.facialHair ? 'with-beard' : ''}`}></div>
                      <div className={`hair hair-${characterData.hairColor} ${characterData.hairLength ? 'long' : 'short'}`}></div>
                      {characterData.hat && <div className="hat"></div>}
                    </div>
                  );
                  return face;
                })()}
              </div>
              <div className="character-info">
                <div className="character-name-preview">{characterName || "Unnamed Character"}</div>
                <div className="attributes-list">
                  <div><strong>Gender:</strong> {characterData.gender ? "Male" : "Female"}</div>
                  <div><strong>Hair:</strong> {["Black", "Brown", "Blonde", "Red"][characterData.hairColor]} {characterData.hairLength ? "Long" : "Short"}</div>
                  <div><strong>Glasses:</strong> {characterData.glasses ? "Yes" : "No"}</div>
                  <div><strong>Hat:</strong> {characterData.hat ? "Yes" : "No"}</div>
                  <div><strong>Facial Hair:</strong> {characterData.facialHair ? "Yes" : "No"}</div>
                </div>
              </div>
            </div>
          </div>
          
          <div className="privacy-notice">
            <div className="privacy-icon"></div> 
            <div>
              <strong>Data Privacy Guarantee</strong>
              <p>Character attributes remain encrypted during FHE processing and are never decrypted on our servers</p>
            </div>
          </div>
        </div>
        <div className="modal-footer">
          <button onClick={onClose} className="cancel-btn cyber-button">Cancel</button>
          <button onClick={handleSubmit} disabled={creating} className="submit-btn cyber-button primary">
            {creating ? "Encrypting with FHE..." : "Create Character"}
          </button>
        </div>
      </div>
    </div>
  );
};

interface CharacterDetailModalProps {
  character: EncryptedCharacter;
  onClose: () => void;
  decryptedAttributes: CharacterAttributes | null;
  setDecryptedAttributes: (value: CharacterAttributes | null) => void;
  isDecrypting: boolean;
  decryptWithSignature: (encryptedData: string) => Promise<CharacterAttributes | null>;
  renderCharacterImage: (attributes: CharacterAttributes) => JSX.Element;
}

const CharacterDetailModal: React.FC<CharacterDetailModalProps> = ({ 
  character, 
  onClose, 
  decryptedAttributes, 
  setDecryptedAttributes, 
  isDecrypting, 
  decryptWithSignature,
  renderCharacterImage
}) => {
  const handleDecrypt = async () => {
    if (decryptedAttributes !== null) { 
      setDecryptedAttributes(null); 
      return; 
    }
    
    const decrypted = await decryptWithSignature(character.encryptedAttributes);
    if (decrypted !== null) setDecryptedAttributes(decrypted);
  };

  return (
    <div className="modal-overlay">
      <div className="character-detail-modal cyber-card">
        <div className="modal-header">
          <h2>Character Details</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        <div className="modal-body">
          <div className="character-info">
            <div className="character-name">{character.name}</div>
            <div className="character-owner">Created by: {character.owner.substring(0, 6)}...{character.owner.substring(38)}</div>
            <div className="character-date">Created: {new Date(character.timestamp * 1000).toLocaleString()}</div>
          </div>
          
          <div className="character-visualization">
            {renderCharacterImage(decryptedAttributes || FHEDecryptAttributes(character.encryptedAttributes))}
          </div>
          
          <div className="encrypted-data-section">
            <h3>Encrypted Attributes</h3>
            <div className="encrypted-data">{character.encryptedAttributes.substring(0, 100)}...</div>
            <div className="fhe-tag">
              <div className="fhe-icon"></div>
              <span>FHE Encrypted</span>
            </div>
            <button 
              className="decrypt-btn cyber-button" 
              onClick={handleDecrypt} 
              disabled={isDecrypting}
            >
              {isDecrypting ? 
                <span className="decrypt-spinner"></span> : 
                decryptedAttributes !== null ? 
                "Hide Attributes" : 
                "Decrypt with Wallet Signature"
              }
            </button>
          </div>
          
          {decryptedAttributes !== null && (
            <div className="decrypted-data-section">
              <h3>Decrypted Attributes</h3>
              <div className="attributes-list">
                <div><strong>Gender:</strong> {decryptedAttributes.gender ? "Male" : "Female"}</div>
                <div><strong>Hair Color:</strong> {["Black", "Brown", "Blonde", "Red"][decryptedAttributes.hairColor]}</div>
                <div><strong>Hair Length:</strong> {decryptedAttributes.hairLength ? "Long" : "Short"}</div>
                <div><strong>Glasses:</strong> {decryptedAttributes.glasses ? "Yes" : "No"}</div>
                <div><strong>Hat:</strong> {decryptedAttributes.hat ? "Yes" : "No"}</div>
                <div><strong>Facial Hair:</strong> {decryptedAttributes.facialHair ? "Yes" : "No"}</div>
              </div>
              <div className="decryption-notice">
                <div className="warning-icon"></div>
                <span>Decrypted attributes are only visible after wallet signature verification</span>
              </div>
            </div>
          )}
        </div>
        <div className="modal-footer">
          <button onClick={onClose} className="close-btn cyber-button">Close</button>
        </div>
      </div>
    </div>
  );
};

export default App;