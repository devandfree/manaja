import { cert, getApp, getApps, initializeApp, type ServiceAccount } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from '../../firebase-applet-config.json';

function parseServiceAccountFromEnv(): ServiceAccount | null {
  const rawJson = process.env['FIREBASE_SERVICE_ACCOUNT_JSON']?.trim();
  if (rawJson) {
    try {
      const decoded = rawJson.startsWith('{')
        ? rawJson
        : Buffer.from(rawJson, 'base64').toString('utf8');
      const parsed = JSON.parse(decoded) as Record<string, unknown>;
      const projectId =
        typeof parsed['project_id'] === 'string'
          ? parsed['project_id']
          : typeof parsed['projectId'] === 'string'
            ? parsed['projectId']
            : firebaseConfig.projectId;
      const clientEmail =
        typeof parsed['client_email'] === 'string'
          ? parsed['client_email']
          : typeof parsed['clientEmail'] === 'string'
            ? parsed['clientEmail']
            : '';
      const rawKey =
        typeof parsed['private_key'] === 'string'
          ? parsed['private_key']
          : typeof parsed['privateKey'] === 'string'
            ? parsed['privateKey']
            : '';
      if (clientEmail && rawKey) {
        return {
          projectId,
          clientEmail,
          privateKey: rawKey.replace(/\\n/g, '\n'),
        };
      }
    } catch {
      console.error('Invalid FIREBASE_SERVICE_ACCOUNT_JSON environment variable.');
    }
  }

  const clientEmail = process.env['FIREBASE_CLIENT_EMAIL']?.trim();
  const privateKey = process.env['FIREBASE_PRIVATE_KEY']?.trim();
  if (clientEmail && privateKey) {
    return {
      projectId: process.env['FIREBASE_PROJECT_ID']?.trim() || firebaseConfig.projectId,
      clientEmail,
      privateKey: privateKey.replace(/\\n/g, '\n'),
    };
  }

  return null;
}

const serviceAccount = parseServiceAccountFromEnv();

const adminApp = getApps().length
  ? getApp()
  : serviceAccount
    ? initializeApp({
        credential: cert(serviceAccount),
        projectId: serviceAccount.projectId || firebaseConfig.projectId,
      })
    : initializeApp({
        projectId: firebaseConfig.projectId,
      });

export const adminAuth = getAuth(adminApp);
