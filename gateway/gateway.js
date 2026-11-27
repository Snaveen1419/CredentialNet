'use strict';

const fs = require('fs');
const grpc = require('@grpc/grpc-js');
const crypto = require('crypto');

const {
    connect,
    signers,
    hash
} = require('@hyperledger/fabric-gateway');

const TEST_NETWORK =
    `${process.env.HOME}/CredentialNet/fabric-samples/test-network`;

const MSP_ID = 'Org1MSP';

const CERT_PATH =
    `${TEST_NETWORK}/organizations/peerOrganizations/org1.example.com/users/Admin@org1.example.com/msp/signcerts`;

const KEY_PATH =
    `${TEST_NETWORK}/organizations/peerOrganizations/org1.example.com/users/Admin@org1.example.com/msp/keystore`;

const TLS_CERT_PATH =
    `${TEST_NETWORK}/organizations/peerOrganizations/org1.example.com/peers/peer0.org1.example.com/tls/ca.crt`;

const PEER_ENDPOINT = 'localhost:7051';
const PEER_HOST_ALIAS = 'peer0.org1.example.com';

function firstFile(directory) {
    const files = fs.readdirSync(directory);

    if (files.length === 0) {
        throw new Error(`No file found in ${directory}`);
    }

    return `${directory}/${files[0]}`;
}

async function main() {
    let client;
    let gateway;

    try {
        const tlsCertificate = fs.readFileSync(TLS_CERT_PATH);

        const tlsCredentials = grpc.credentials.createSsl(
            tlsCertificate
        );

        client = new grpc.Client(
            PEER_ENDPOINT,
            tlsCredentials,
            {
                'grpc.ssl_target_name_override': PEER_HOST_ALIAS,
                'grpc.default_authority': PEER_HOST_ALIAS
            }
        );

        const certificate = fs.readFileSync(firstFile(CERT_PATH));
        const privateKey = fs.readFileSync(firstFile(KEY_PATH));

        const identity = {
            mspId: MSP_ID,
            credentials: certificate
        };

        const signer = signers.newPrivateKeySigner(
            crypto.createPrivateKey(privateKey)
        );

        gateway = connect({
            client,
            identity,
            signer,
            hash: hash.sha256
        });

        console.log('Fabric Gateway connection established.');

        const network = gateway.getNetwork('credentialchannel');

        const contract = network.getContract('credentialnet');

        const result = await contract.evaluateTransaction(
            'GetCredential',
            'CRED2026001'
        );

        console.log('Credential retrieved from Fabric ledger:');

        console.log(
            JSON.stringify(
                JSON.parse(Buffer.from(result).toString('utf8')),
                null,
                2
            )
        );

    } catch (error) {
        console.error('Gateway connection or query failed:');
        console.error(error);
        process.exitCode = 1;

    } finally {
        if (gateway) gateway.close();
        if (client) client.close();
    }
}

main();
