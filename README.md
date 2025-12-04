# Guess Who? FHE Plus: The Encrypted Social Party Game 🎉

Guess Who? FHE Plus is an innovative upgrade to the classic "Guess Who?" game, powered by **Zama's Fully Homomorphic Encryption technology**. This entertaining and interactive social party game introduces a layer of complexity that enhances the experience while maintaining the confidentiality of character attributes through advanced encryption. Dive into a world where players can execute intricate logical queries, making each game not just fun but also a challenge for the mind!

## The Challenge 🧩

Traditional party games often fall short when it comes to retaining player interest over time. "Guess Who?" can become predictable, leading to repetitive gameplay. Players crave new challenges and strategic depth, but incorporating complexity often compromises user experience or reveals sensitive information about the game characters. Guess Who? FHE Plus addresses this issue by transforming a beloved classic into a thrilling, cerebral experience while ensuring that character attributes remain secure and private.

## How FHE Changes the Game 🔑

Fully Homomorphic Encryption (FHE) enables computations on encrypted data without needing to decrypt it first. This unique capability allows players to pose intricate questions such as “Is your character both male and has long hair?” without revealing the underlying character attributes until the end of the game. By using **Zama's open-source libraries**, including the **Concrete** and **zama-fhe SDK**, we create a seamless and secure gameplay environment. Players can enjoy deep strategic elements without compromising confidentiality.

## Core Features 🌟

- **Encrypted Character Attributes**: Enjoy gameplay with characters whose attributes are FHE encrypted, ensuring privacy and security.
- **Complex Logical Queries**: Players can formulate advanced questions, increasing the game’s logical reasoning challenge.
- **Interactive Character Panel**: A user-friendly interface where players can view encrypted character details while enjoying the new query features.
- **Enhanced Gameplay Dynamics**: Elevate the party game experience with deeper strategy and intellectual engagement.
- **Cartoon and Party Style**: Designed to maintain a fun, engaging atmosphere with colorful graphics and lively animations.

## Technology Stack ⚙️

- **Zama FHE SDK**: The backbone for implementing fully homomorphic encryption.
- **Node.js**: For building the server-side logic.
- **Hardhat**: A development environment to facilitate deploying smart contracts.
- **React**: Frontend framework for the game interface.

## Directory Structure 📂

Here's the layout of the project:

```
Guess_Who_FHE_Plus/
├── contracts/
│   ├── Guess_Who_FHE_Plus.sol
├── src/
│   ├── components/
│   ├── App.js
├── public/
│   ├── index.html
├── package.json
├── hardhat.config.js
```

## Installation Instructions 🛠️

To get this project up and running, ensure you meet the following prerequisites:

1. **Node.js**: Make sure you have Node.js installed.
2. **Dependencies**: This project utilizes Hardhat for smart contract development.

Once you have downloaded the project, navigate to the project directory and run:

```bash
npm install
```

This command will install all necessary dependencies, including Zama FHE libraries, ensuring the game operates smoothly.

## Build and Run the Game 🚀

After installation, you can build and run the application with the following commands:

1. **Compile Smart Contracts**:
   ```bash
   npx hardhat compile
   ```

2. **Run Tests**: To ensure the smart contracts are working as expected, execute:
   ```bash
   npx hardhat test
   ```

3. **Start the Development Server**:
   ```bash
   npm start
   ```

Open your browser, and navigate to `localhost:3000` to enjoy the ultimate guessing game experience!

## Sample Code Snippet 📝

Here's an example of how you can implement a complex query in the game:

```javascript
async function checkCharacterAttributes(characterId) {
    const query = {
        "type": "AND",
        "conditions": [
            { "attribute": "gender", "value": "male" },
            { "attribute": "hair", "value": "long" }
        ]
    };

    const result = await gameContract.callFunction("queryCharacter", characterId, query);
    return result;
}
```

In this snippet, players can query character attributes securely, maintaining the encrypted nature of the data while performing logical operations.

## Acknowledgements 🙏

Powered by **Zama**, we express our sincere gratitude to the Zama team for their pioneering work and open-source tools that make confidential blockchain applications possible. Your contributions allow us to innovate while ensuring user privacy and security.

Get ready to challenge your friends with Guess Who? FHE Plus, where encrypted secrets and clever deductions create unforgettable gaming moments! Enjoy playing! 🎮✨