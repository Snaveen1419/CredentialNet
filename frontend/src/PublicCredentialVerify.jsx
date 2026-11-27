import { useEffect, useState } from "react";
import {
  ShieldCheck, ShieldAlert, Loader2, Blocks, AlertCircle
} from "lucide-react";
import { api } from "./api";
import "./PublicCredentialVerify.css";

export default function PublicCredentialVerify({ token }) {
  const [loading, setLoading] = useState(true);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function verify() {
      if (!token) {
        setError("The verification QR code is incomplete.");
        setLoading(false);
        return;
      }

      try {
        const response = await api.verifyPublicQR(token);
        if (active) setResult(response);
      } catch (err) {
        if (active) setError(err.message || "Unable to verify this credential.");
      } finally {
        if (active) setLoading(false);
      }
    }

    verify();

    return () => {
      active = false;
    };
  }, [token]);

  const credential = result?.credential || {};
  const verified = result?.verified === true;

  return (
    <main className="public-verify-page">
      <section className="public-verify-card">
        <div className="public-brand">
          <div className="public-brand-icon"><Blocks size={23}/></div>
          <div>
            <strong>Credential<span>Net</span></strong>
            <small>PUBLIC CREDENTIAL VERIFICATION</small>
          </div>
        </div>

        {loading ? (
          <div className="public-state">
            <Loader2 className="spin" size={36}/>
            <h1>Verifying credential</h1>
            <p>Checking the QR token and the latest blockchain record...</p>
          </div>
        ) : error ? (
          <div className="public-state">
            <div className="public-status-icon invalid"><ShieldAlert size={34}/></div>
            <h1>Verification unavailable</h1>
            <p>{error}</p>
            <div className="public-warning">
              <AlertCircle size={17}/>
              Do not treat this credential as verified.
            </div>
          </div>
        ) : (
          <>
            <div className={`public-status-icon ${verified ? "valid" : "invalid"}`}>
              {verified ? <ShieldCheck size={36}/> : <ShieldAlert size={36}/>}
            </div>

            <div className={`public-status-label ${verified ? "valid" : "invalid"}`}>
              {verified ? "CREDENTIAL VERIFIED" : "CREDENTIAL NOT VALID"}
            </div>

            <h1>{verified ? "Authentic credential" : "Verification failed"}</h1>
            <p className="public-reason">{result.reason}</p>

            <div className="public-details">
              <div>
                <span>Credential ID</span>
                <strong>{credential.credentialId || "Unavailable"}</strong>
              </div>
              <div>
                <span>Degree / Program</span>
                <strong>{credential.degree || "Unavailable"}</strong>
              </div>
              <div>
                <span>Graduation year</span>
                <strong>{credential.graduationYear || "Unavailable"}</strong>
              </div>
              <div>
                <span>Institution</span>
                <strong>{credential.institutionName || "Unavailable"}</strong>
              </div>
              <div>
                <span>Issued at</span>
                <strong>
                  {credential.issuedAt
                    ? new Date(credential.issuedAt).toLocaleString()
                    : "Unavailable"}
                </strong>
              </div>
              <div>
                <span>Blockchain status</span>
                <strong className={verified ? "valid-text" : "invalid-text"}>
                  {result.status || "UNKNOWN"}
                </strong>
              </div>
            </div>

            <div className="public-source">
              <Blocks size={16}/>
              Verification source: {result.verificationSource || "Blockchain"}
            </div>
          </>
        )}

        <footer className="public-footer">
          CredentialNet · Academic credential verification
        </footer>
      </section>
    </main>
  );
}
