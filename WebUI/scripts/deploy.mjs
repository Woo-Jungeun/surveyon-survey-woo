import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const distPath = path.join(projectRoot, 'dist');
const envFilePath = path.join(projectRoot, '.env.deploy.local');

function loadEnvFile(filePath) {
  const result = {};
  if (!fs.existsSync(filePath)) return result;
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let val = line.slice(eqIndex + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    result[key] = val;
  }
  return result;
}

const fileEnv = loadEnvFile(envFilePath);
const getCfg = (key, fallback = '') => process.env[key] || fileEnv[key] || fallback;

const msdeployExe = getCfg(
  'DEPLOY_MSDEPLOY_PATH',
  'C:\\Program Files\\IIS\\Microsoft Web Deploy V3\\msdeploy.exe'
);
const computerName = getCfg('DEPLOY_COMPUTER_NAME');
const contentPath = getCfg('DEPLOY_CONTENT_PATH', 'SurveyON_TEST/survey_management');
const deployUser = getCfg('DEPLOY_USER') || getCfg('DEPLOY_USERNAME');
const deployPassword = getCfg('DEPLOY_PASSWORD');
const skipWebConfig = getCfg('DEPLOY_SKIP_WEB_CONFIG', 'false').toLowerCase() === 'true';
const allowRootDeploy = getCfg('ALLOW_ROOT_DEPLOY', 'false').toLowerCase() === 'true';

if (!fs.existsSync(distPath)) {
  console.error('[deploy] dist 폴더가 존재하지 않습니다. 먼저 npm run build를 실행해 주세요.');
  process.exit(1);
}

// 배포 산출물 내 민감/심볼/소스맵 파일 유입 여부 사전 차단
const forbiddenExts = ['.map', '.pdb', '.env', '.bak', '.sql'];
function assertCleanDist(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '.git') {
        console.error('[deploy] dist 내부에 .git 폴더가 포함되어 배포를 중단합니다.');
        process.exit(1);
      }
      assertCleanDist(full);
    } else {
      const lower = entry.name.toLowerCase();
      if (forbiddenExts.some((ext) => lower.endsWith(ext))) {
        console.error(`[deploy] 배포 금지 확장자 파일이 감지되어 배포를 중단합니다: ${full}`);
        process.exit(1);
      }
    }
  }
}
assertCleanDist(distPath);

if (!computerName || !deployUser || !deployPassword) {
  console.error(
    '[deploy] 배포 접속 정보가 설정되지 않았습니다. WebUI/.env.example을 복사해 WebUI/.env.deploy.local에 접속 정보를 설정해 주세요.'
  );
  process.exit(1);
}

// 메인 포털 루트(SurveyON_TEST) 덮어쓰기 사고 방지 가드
if (!contentPath.includes('/') && !contentPath.includes('\\') && !allowRootDeploy) {
  console.error(
    `[deploy] 안전 차단: DEPLOY_CONTENT_PATH("${contentPath}")에 하위 경로가 없습니다. 메인 포털 루트 덮어쓰기 방지를 위해 "SurveyON_TEST/survey_management" 형태로 지정해 주세요.`
  );
  process.exit(1);
}

if (!fs.existsSync(msdeployExe)) {
  console.error(`[deploy] msdeploy.exe를 찾을 수 없습니다: ${msdeployExe}`);
  process.exit(1);
}

const destArg = [
  `contentPath=${contentPath}`,
  `ComputerName=${computerName}`,
  `UserName=${deployUser}`,
  `Password=${deployPassword}`,
  'AuthType=Basic',
].join(',');

const args = [
  '-verb:sync',
  `-source:contentPath=${distPath}`,
  `-dest:${destArg}`,
  '-allowUntrusted',
  '-enableRule:AppOffline',
  '-enableRule:DoNotDeleteRule',
  '-disableLink:AppPoolExtension',
  '-disableLink:ContentExtension',
  '-disableLink:CertificateExtension',
];

if (skipWebConfig) {
  args.push('-skip:objectName=filePath,absolutePath=.*\\\\web\\.config');
}

console.log(`[deploy] 배포 시작 -> ${contentPath} (${computerName})`);
try {
  execFileSync(msdeployExe, args, { stdio: 'inherit' });
  console.log(`[deploy] 배포 완료 -> ${contentPath}`);
} catch {
  console.error('[deploy] msdeploy 실행 중 오류가 발생했습니다.');
  process.exit(1);
}

