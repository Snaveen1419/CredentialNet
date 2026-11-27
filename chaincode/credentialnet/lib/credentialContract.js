'use strict';

const { Contract } = require('fabric-contract-api');

function getTxTimestampISO(ctx) {
    const timestamp = ctx.stub.getTxTimestamp();

    const milliseconds =
        Number(timestamp.seconds) * 1000 +
        Math.floor(Number(timestamp.nanos || 0) / 1000000);

    return new Date(milliseconds).toISOString();
}

class CredentialContract extends Contract {

    async IssueCredential(ctx, credentialId, studentId, institutionId,
        degree, graduationYear, certificateHash) {

        const existing = await ctx.stub.getState(credentialId);

        if (existing && existing.length > 0) {
            throw new Error(`Credential ${credentialId} already exists`);
        }

        const credential = {
            credentialId,
            studentId,
            institutionId,
            degree,
            graduationYear,
            certificateHash,
            status: 'VALID',
            issuedAt: getTxTimestampISO(ctx)
        };

        await ctx.stub.putState(
            credentialId,
            Buffer.from(JSON.stringify(credential))
        );

        return JSON.stringify(credential);
    }

    async GetCredential(ctx, credentialId) {
        const data = await ctx.stub.getState(credentialId);

        if (!data || data.length === 0) {
            throw new Error(`Credential ${credentialId} does not exist`);
        }

        return data.toString();
    }

    async VerifyCredential(ctx, credentialId, certificateHash) {
        const data = await ctx.stub.getState(credentialId);

        if (!data || data.length === 0) {
            return JSON.stringify({
                verified: false,
                reason: 'CREDENTIAL_NOT_FOUND'
            });
        }

        const credential = JSON.parse(data.toString());

        const verified =
            credential.status === 'VALID' &&
            credential.certificateHash === certificateHash;

        return JSON.stringify({
            verified,
            credentialId,
            status: credential.status,
            reason: verified ? 'VALID_CREDENTIAL' : 'INVALID_OR_REVOKED'
        });
    }

    async GetAllCredentials(ctx) {
        const iterator = await ctx.stub.getStateByRange('', '');
        const credentials = [];

        try {
            while (true) {
                const result = await iterator.next();

                if (result.value && result.value.value) {
                    const credential = JSON.parse(
                        result.value.value.toString('utf8')
                    );

                    // Institution records use a separate key namespace.
                    if (credential.credentialId) {
                        credentials.push(credential);
                    }
                }

                if (result.done) {
                    break;
                }
            }
        } finally {
            await iterator.close();
        }

        return JSON.stringify(credentials);
    }

    async GetCredentialHistory(ctx, credentialId) {
        if (!credentialId || !credentialId.trim()) {
            throw new Error('Credential ID is required');
        }

        const iterator = await ctx.stub.getHistoryForKey(credentialId);
        const history = [];

        try {
            while (true) {
                const result = await iterator.next();

                if (result.value) {
                    const record = result.value;

                    const seconds = Number(record.timestamp.seconds);
                    const nanos = Number(record.timestamp.nanos || 0);

                    const timestamp = new Date(
                        seconds * 1000 + Math.floor(nanos / 1000000)
                    ).toISOString();

                    let value = null;

                    if (record.value && record.value.length > 0) {
                        value = JSON.parse(
                            record.value.toString('utf8')
                        );
                    }

                    history.push({
                        transactionId: record.txId,
                        timestamp,
                        isDelete: record.isDelete,
                        value
                    });
                }

                if (result.done) {
                    break;
                }
            }
        } finally {
            await iterator.close();
        }

        return JSON.stringify({
            credentialId,
            historyCount: history.length,
            history
        });
    }

    async RevokeCredential(ctx, credentialId, reason) {
        const data = await ctx.stub.getState(credentialId);

        if (!data || data.length === 0) {
            throw new Error(`Credential ${credentialId} does not exist`);
        }

        const credential = JSON.parse(data.toString());

        credential.status = 'REVOKED';
        credential.revocationReason = reason;
        credential.revokedAt = getTxTimestampISO(ctx);

        await ctx.stub.putState(
            credentialId,
            Buffer.from(JSON.stringify(credential))
        );

        return JSON.stringify(credential);
    }


    async RegisterInstitution(
        ctx,
        institutionId,
        institutionName,
        institutionType,
        metadataHash
    ) {
        if (
            !institutionId?.trim() ||
            !institutionName?.trim() ||
            !institutionType?.trim() ||
            !metadataHash?.trim()
        ) {
            throw new Error('All institution registration fields are required');
        }

        const key = `INSTITUTION_${institutionId}`;
        const existing = await ctx.stub.getState(key);

        if (existing && existing.length > 0) {
            throw new Error(`Institution ${institutionId} already exists`);
        }

        const timestamp = getTxTimestampISO(ctx);

        const institution = {
            institutionId,
            institutionName,
            institutionType,
            metadataHash,
            status: 'PENDING',
            registeredAt: timestamp,
            updatedAt: timestamp
        };

        await ctx.stub.putState(
            key,
            Buffer.from(JSON.stringify(institution))
        );

        return JSON.stringify(institution);
    }

    async GetInstitution(ctx, institutionId) {
        if (!institutionId?.trim()) {
            throw new Error('Institution ID is required');
        }

        const key = `INSTITUTION_${institutionId}`;
        const data = await ctx.stub.getState(key);

        if (!data || data.length === 0) {
            throw new Error(`Institution ${institutionId} does not exist`);
        }

        return data.toString('utf8');
    }

    async GetAllInstitutions(ctx) {
        const iterator = await ctx.stub.getStateByRange(
            'INSTITUTION_',
            'INSTITUTION_\uffff'
        );

        const institutions = [];

        try {
            while (true) {
                const result = await iterator.next();

                if (result.value && result.value.value) {
                    institutions.push(
                        JSON.parse(result.value.value.toString('utf8'))
                    );
                }

                if (result.done) {
                    break;
                }
            }
        } finally {
            await iterator.close();
        }

        return JSON.stringify(institutions);
    }

    async UpdateInstitutionStatus(
        ctx,
        institutionId,
        newStatus,
        reason
    ) {
        if (!institutionId?.trim()) {
            throw new Error('Institution ID is required');
        }

        const allowedStatuses = ['ACTIVE', 'SUSPENDED'];

        if (!allowedStatuses.includes(newStatus)) {
            throw new Error('Status must be ACTIVE or SUSPENDED');
        }

        const key = `INSTITUTION_${institutionId}`;
        const data = await ctx.stub.getState(key);

        if (!data || data.length === 0) {
            throw new Error(`Institution ${institutionId} does not exist`);
        }

        const institution = JSON.parse(data.toString('utf8'));

        institution.status = newStatus;
        institution.statusReason = reason || '';
        institution.updatedAt = getTxTimestampISO(ctx);

        await ctx.stub.putState(
            key,
            Buffer.from(JSON.stringify(institution))
        );

        return JSON.stringify(institution);
    }

    async GetInstitutionHistory(ctx, institutionId) {
        if (!institutionId?.trim()) {
            throw new Error('Institution ID is required');
        }

        const key = `INSTITUTION_${institutionId}`;
        const iterator = await ctx.stub.getHistoryForKey(key);
        const history = [];

        try {
            while (true) {
                const result = await iterator.next();

                if (result.value) {
                    const record = result.value;
                    const seconds = Number(record.timestamp.seconds);
                    const nanos = Number(record.timestamp.nanos || 0);

                    const timestamp = new Date(
                        seconds * 1000 + Math.floor(nanos / 1000000)
                    ).toISOString();

                    let value = null;

                    if (record.value && record.value.length > 0) {
                        value = JSON.parse(
                            record.value.toString('utf8')
                        );
                    }

                    history.push({
                        transactionId: record.txId,
                        timestamp,
                        isDelete: record.isDelete,
                        value
                    });
                }

                if (result.done) {
                    break;
                }
            }
        } finally {
            await iterator.close();
        }

        return JSON.stringify({
            institutionId,
            historyCount: history.length,
            history
        });
    }

}

module.exports = CredentialContract;
