'use strict';

const http = require('http');
const { URL } = require('url');

const fabric = require('./fabricService');

const HOST = '127.0.0.1';
const PORT = 3001;
const MAX_BODY_SIZE = 1024 * 1024;

function send(res, status, data) {
    res.writeHead(status, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store'
    });

    res.end(JSON.stringify(data));
}

function readBody(req) {
    return new Promise((resolve, reject) => {
        let body = '';
        let size = 0;

        req.on('data', chunk => {
            size += chunk.length;

            if (size > MAX_BODY_SIZE) {
                reject(new Error('Request body too large.'));
                req.destroy();
                return;
            }

            body += chunk.toString();
        });

        req.on('end', () => {
            try {
                resolve(body ? JSON.parse(body) : {});
            } catch {
                reject(new Error('Invalid JSON request body.'));
            }
        });

        req.on('error', reject);
    });
}

const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${HOST}:${PORT}`);
    const method = req.method;

    try {
        if (method === 'GET' && url.pathname === '/api/health') {
            const credential = await fabric.getCredential('CRED2026001');

            return send(res, 200, {
                status: 'healthy',
                service: 'CredentialNet Gateway',
                fabric: 'connected',
                channel: 'credentialchannel',
                chaincode: 'credentialnet',
                ledgerQuery: credential.credentialId
            });
        }

        if (method === 'POST' && url.pathname === '/api/credentials') {
            const body = await readBody(req);

            const result = await fabric.issueCredential({
                credentialId: body.credentialId,
                studentId: body.studentId,
                institutionId: body.institutionId,
                degree: body.degree,
                graduationYear: body.graduationYear,
                certificateHash: body.certificateHash
            });

            return send(res, 201, {
                success: true,
                message: 'Credential issued and committed to Fabric.',
                credential: result.credential,
                transactionId: result.transactionId
            });
        }

        if (method === 'GET' && url.pathname === '/api/credentials') {
            const credentials = await fabric.getAllCredentials();

            return send(res, 200, {
                success: true,
                count: credentials.length,
                credentials
            });
        }


        // Institution registration on Fabric
        if (method === 'POST' && url.pathname === '/api/institutions') {
            const body = await readBody(req);

            const result = await fabric.registerInstitution({
                institutionId: body.institutionId,
                institutionName: body.institutionName,
                institutionType: body.institutionType,
                metadataHash: body.metadataHash
            });

            return send(res, 201, {
                success: true,
                message: 'Institution registration submitted to Fabric.',
                institution: result.institution,
                transactionId: result.transactionId
            });
        }

        // List institutions from Fabric
        if (method === 'GET' && url.pathname === '/api/institutions') {
            const institutions = await fabric.getAllInstitutions();

            return send(res, 200, {
                success: true,
                count: institutions.length,
                institutions
            });
        }

        // Institution transaction history
        const institutionHistoryMatch = url.pathname.match(
            /^\/api\/institutions\/([^/]+)\/history$/
        );

        if (method === 'GET' && institutionHistoryMatch) {
            const institutionId = decodeURIComponent(
                institutionHistoryMatch[1]
            );

            const history = await fabric.getInstitutionHistory(institutionId);

            return send(res, 200, {
                success: true,
                history
            });
        }

        // Update institution status
        const institutionStatusMatch = url.pathname.match(
            /^\/api\/institutions\/([^/]+)\/status$/
        );

        if (method === 'PATCH' && institutionStatusMatch) {
            const institutionId = decodeURIComponent(
                institutionStatusMatch[1]
            );
            const body = await readBody(req);

            const result = await fabric.updateInstitutionStatus(
                institutionId,
                body.status,
                body.reason || ''
            );

            return send(res, 200, {
                success: true,
                message: 'Institution status updated on Fabric.',
                institution: result.institution,
                transactionId: result.transactionId
            });
        }

        // Retrieve one institution
        const institutionMatch = url.pathname.match(
            /^\/api\/institutions\/([^/]+)$/
        );

        if (method === 'GET' && institutionMatch) {
            const institutionId = decodeURIComponent(
                institutionMatch[1]
            );

            const institution = await fabric.getInstitution(institutionId);

            return send(res, 200, {
                success: true,
                institution
            });
        }

        const credentialMatch = url.pathname.match(
            /^\/api\/credentials\/([^/]+)$/
        );

        if (method === 'GET' && credentialMatch) {
            const credentialId = decodeURIComponent(credentialMatch[1]);
            const result = await fabric.getCredential(credentialId);

            return send(res, 200, {
                success: true,
                credential: result
            });
        }

        const historyMatch = url.pathname.match(
            /^\/api\/credentials\/([^/]+)\/history$/
        );

        if (method === 'GET' && historyMatch) {
            const credentialId = decodeURIComponent(historyMatch[1]);
            const result = await fabric.getCredentialHistory(credentialId);

            return send(res, 200, {
                success: true,
                history: result
            });
        }

        const verifyMatch = url.pathname.match(
            /^\/api\/credentials\/([^/]+)\/verify$/
        );

        if (method === 'POST' && verifyMatch) {
            const credentialId = decodeURIComponent(verifyMatch[1]);
            const body = await readBody(req);

            const result = await fabric.verifyCredential(
                credentialId,
                body.certificateHash
            );

            return send(res, 200, {
                success: true,
                verification: result
            });
        }

        const revokeMatch = url.pathname.match(
            /^\/api\/credentials\/([^/]+)\/revoke$/
        );

        if (method === 'POST' && revokeMatch) {
            const credentialId = decodeURIComponent(revokeMatch[1]);
            const body = await readBody(req);

            const result = await fabric.revokeCredential(
                credentialId,
                body.reason
            );

            return send(res, 200, {
                success: true,
                message: 'Credential revocation committed to Fabric.',
                credential: result.credential,
                transactionId: result.transactionId
            });
        }

        return send(res, 404, {
            success: false,
            error: 'API route not found.'
        });

    } catch (error) {
        console.error('API error:', error.message);

        const message = error.message || 'Internal server error';

        const status =
            message.includes('is required') ||
            message.includes('Invalid JSON')
                ? 400
                : message.includes('does not exist')
                    ? 404
                    : 500;

        return send(res, status, {
            success: false,
            error: message
        });
    }
});

server.listen(PORT, HOST, () => {
    console.log(`CredentialNet Gateway API running at http://${HOST}:${PORT}`);
    console.log('Fabric channel: credentialchannel');
});

function shutdown() {
    console.log('\nClosing CredentialNet Gateway API...');
    server.close(() => {
        fabric.closeGateway();
        process.exit(0);
    });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
