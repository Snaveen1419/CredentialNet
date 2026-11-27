'use strict';

const fs = require('fs');
const path = require('path');
const grpc = require('@grpc/grpc-js');
const crypto = require('crypto');

const {
    connect,
    signers,
    hash
} = require('@hyperledger/fabric-gateway');

const TEST_NETWORK =
    path.join(process.env.HOME, 'CredentialNet/fabric-samples/test-network');

const MSP_ID = 'Org1MSP';

const CERT_PATH = path.join(
    TEST_NETWORK,
    'organizations/peerOrganizations/org1.example.com/users/Admin@org1.example.com/msp/signcerts'
);

const KEY_PATH = path.join(
    TEST_NETWORK,
    'organizations/peerOrganizations/org1.example.com/users/Admin@org1.example.com/msp/keystore'
);

const TLS_CERT_PATH = path.join(
    TEST_NETWORK,
    'organizations/peerOrganizations/org1.example.com/peers/peer0.org1.example.com/tls/ca.crt'
);

const PEER_ENDPOINT = 'localhost:7051';
const PEER_HOST_ALIAS = 'peer0.org1.example.com';

let client;
let gateway;
let contract;

function firstFile(directory) {
    const files = fs.readdirSync(directory);

    if (files.length === 0) {
        throw new Error(`No file found in ${directory}`);
    }

    return path.join(directory, files[0]);
}

async function getContract() {
    if (contract) {
        return contract;
    }

    const tlsCertificate = fs.readFileSync(TLS_CERT_PATH);

    const tlsCredentials = grpc.credentials.createSsl(tlsCertificate);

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

    const network = gateway.getNetwork('credentialchannel');
    contract = network.getContract('credentialnet');

    console.log('Connected to CredentialNet Fabric ledger.');

    return contract;
}

function decodeResult(result) {
    const output = Buffer.from(result).toString('utf8');

    if (!output) {
        return null;
    }

    try {
        return JSON.parse(output);
    } catch {
        return output;
    }
}

function requireFields(values) {
    for (const [name, value] of Object.entries(values)) {
        if (typeof value !== 'string' || !value.trim()) {
            throw new Error(`${name} is required.`);
        }
    }
}

function hashCertificate(fileBuffer) {
    if (!Buffer.isBuffer(fileBuffer) || fileBuffer.length === 0) {
        throw new Error('A non-empty certificate file is required.');
    }

    return crypto
        .createHash('sha256')
        .update(fileBuffer)
        .digest('hex');
}

async function issueCredential({
    credentialId,
    studentId,
    institutionId,
    degree,
    graduationYear,
    certificateHash
}) {
    requireFields({
        credentialId,
        studentId,
        institutionId,
        degree,
        graduationYear,
        certificateHash
    });

    const fabricContract = await getContract();

    const proposal = fabricContract.newProposal('IssueCredential', {
        arguments: [
            credentialId,
            studentId,
            institutionId,
            degree,
            graduationYear,
            certificateHash
        ]
    });

    const transactionId = proposal.getTransactionId();
    const endorsedTransaction = await proposal.endorse();
    const submittedTransaction = await endorsedTransaction.submit();
    const commitStatus = await submittedTransaction.getStatus();

    if (!commitStatus.successful) {
        throw new Error(
            `Fabric issuance transaction ${transactionId} failed validation. Code: ${commitStatus.code}`
        );
    }

    return {
        credential: decodeResult(endorsedTransaction.getResult()),
        transactionId
    };
}

async function getCredential(credentialId) {
    requireFields({ credentialId });

    const fabricContract = await getContract();

    const result = await fabricContract.evaluateTransaction(
        'GetCredential',
        credentialId
    );

    return decodeResult(result);
}

async function getAllCredentials() {
    const fabricContract = await getContract();

    const result = await fabricContract.evaluateTransaction(
        'GetAllCredentials'
    );

    return decodeResult(result);
}

async function getCredentialHistory(credentialId) {
    requireFields({ credentialId });

    const fabricContract = await getContract();

    const result = await fabricContract.evaluateTransaction(
        'GetCredentialHistory',
        credentialId
    );

    return decodeResult(result);
}

async function verifyCredential(credentialId, certificateHash) {
    requireFields({ credentialId, certificateHash });

    const fabricContract = await getContract();

    const result = await fabricContract.evaluateTransaction(
        'VerifyCredential',
        credentialId,
        certificateHash
    );

    return decodeResult(result);
}

async function revokeCredential(credentialId, reason) {
    requireFields({ credentialId, reason });

    const fabricContract = await getContract();

    const proposal = fabricContract.newProposal('RevokeCredential', {
        arguments: [credentialId, reason]
    });

    const transactionId = proposal.getTransactionId();
    const endorsedTransaction = await proposal.endorse();
    const submittedTransaction = await endorsedTransaction.submit();
    const commitStatus = await submittedTransaction.getStatus();

    if (!commitStatus.successful) {
        throw new Error(
            `Fabric revocation transaction ${transactionId} failed validation. Code: ${commitStatus.code}`
        );
    }

    return {
        credential: decodeResult(endorsedTransaction.getResult()),
        transactionId
    };
}


async function registerInstitution({
    institutionId,
    institutionName,
    institutionType,
    metadataHash
}) {
    requireFields({
        institutionId,
        institutionName,
        institutionType,
        metadataHash
    });

    const fabricContract = await getContract();

    const proposal = fabricContract.newProposal('RegisterInstitution', {
        arguments: [
            institutionId,
            institutionName,
            institutionType,
            metadataHash
        ]
    });

    const transactionId = proposal.getTransactionId();
    const endorsedTransaction = await proposal.endorse();
    const submittedTransaction = await endorsedTransaction.submit();
    const commitStatus = await submittedTransaction.getStatus();

    if (!commitStatus.successful) {
        throw new Error(
            `Fabric registration transaction ${transactionId} failed validation. Code: ${commitStatus.code}`
        );
    }

    return {
        institution: decodeResult(endorsedTransaction.getResult()),
        transactionId
    };
}

async function getInstitution(institutionId) {
    requireFields({ institutionId });

    const fabricContract = await getContract();

    const result = await fabricContract.evaluateTransaction(
        'GetInstitution',
        institutionId
    );

    return decodeResult(result);
}

async function getAllInstitutions() {
    const fabricContract = await getContract();

    const result = await fabricContract.evaluateTransaction(
        'GetAllInstitutions'
    );

    return decodeResult(result);
}

async function updateInstitutionStatus(
    institutionId,
    status,
    reason = ''
) {
    requireFields({ institutionId, status });

    const fabricContract = await getContract();

    const proposal = fabricContract.newProposal('UpdateInstitutionStatus', {
        arguments: [
            institutionId,
            status,
            reason
        ]
    });

    const transactionId = proposal.getTransactionId();
    const endorsedTransaction = await proposal.endorse();
    const submittedTransaction = await endorsedTransaction.submit();
    const commitStatus = await submittedTransaction.getStatus();

    if (!commitStatus.successful) {
        throw new Error(
            `Fabric status transaction ${transactionId} failed validation. Code: ${commitStatus.code}`
        );
    }

    return {
        institution: decodeResult(endorsedTransaction.getResult()),
        transactionId
    };
}

async function getInstitutionHistory(institutionId) {
    requireFields({ institutionId });

    const fabricContract = await getContract();

    const result = await fabricContract.evaluateTransaction(
        'GetInstitutionHistory',
        institutionId
    );

    return decodeResult(result);
}

function closeGateway() {
    if (gateway) {
        gateway.close();
        gateway = undefined;
        contract = undefined;
    }

    if (client) {
        client.close();
        client = undefined;
    }
}

module.exports = {
    issueCredential,
    getCredential,
    getAllCredentials,
    getCredentialHistory,
    verifyCredential,
    revokeCredential,
    registerInstitution,
    getInstitution,
    getAllInstitutions,
    updateInstitutionStatus,
    getInstitutionHistory,
    hashCertificate,
    closeGateway
};
