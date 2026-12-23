#!/usr/bin/env bash
# GitHub 가 서버·규칙을 배포할 수 있게 구글 쪽을 한 번 설정해요 (.github/workflows/server.yml 이 써요)
# 구글 클라우드 셸(https://shell.cloud.google.com)에서 프로젝트 주인 계정으로 실행 · 여러 번 해도 괜찮아요
# 열쇠(비밀값)는 만들지 않아요. 이 저장소의 main 에 있는 server.yml 만 배포 계정을 빌릴 수 있어요.
set -euo pipefail

P=sodam-notify
REPO_ID=1471289260 # GitHub ianwonjekim/sodam-notify 의 번호 (이름을 바꿔도 그대로)
SA=github-deploy@$P.iam.gserviceaccount.com
export CLOUDSDK_CORE_DISABLE_PROMPTS=1

NUM=$(gcloud projects describe $P --format='value(projectNumber)')
POOL=projects/$NUM/locations/global/workloadIdentityPools/github

echo '1/4 필요한 구글 기능 켜기'
gcloud services enable iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com \
  cloudresourcemanager.googleapis.com --project=$P

echo '2/4 배포 전용 계정 만들기'
gcloud iam service-accounts describe $SA --project=$P >/dev/null 2>&1 ||
  gcloud iam service-accounts create github-deploy --project=$P --display-name='GitHub 배포'
for _ in $(seq 12); do
  gcloud iam service-accounts describe $SA --project=$P >/dev/null 2>&1 && break
  sleep 5
done
sleep 10

echo '3/4 배포에 필요한 권한만 주기'
for r in firebase.viewer firebaserules.admin cloudfunctions.admin run.admin cloudscheduler.admin \
  secretmanager.viewer artifactregistry.reader serviceusage.serviceUsageConsumer browser; do
  gcloud projects add-iam-policy-binding $P --member=serviceAccount:$SA --role=roles/$r --condition=None >/dev/null
  echo "  $r"
done
# 서버 함수가 쓰는 기본 계정으로 배포할 권한
for s in $NUM-compute@developer.gserviceaccount.com $P@appspot.gserviceaccount.com; do
  if gcloud iam service-accounts describe $s --project=$P >/dev/null 2>&1; then
    gcloud iam service-accounts add-iam-policy-binding $s --project=$P \
      --member=serviceAccount:$SA --role=roles/iam.serviceAccountUser --condition=None >/dev/null
  fi
done

echo '4/4 GitHub 와 연결하기'
gcloud iam workload-identity-pools describe github --project=$P --location=global >/dev/null 2>&1 ||
  gcloud iam workload-identity-pools create github --project=$P --location=global --display-name='GitHub'
COND="assertion.repository_id == '$REPO_ID' && assertion.workflow_ref.endsWith('/.github/workflows/server.yml@refs/heads/main')"
MAP='google.subject=assertion.sub,attribute.repository_id=assertion.repository_id'
if gcloud iam workload-identity-pools providers describe sodam-notify --project=$P --location=global \
  --workload-identity-pool=github >/dev/null 2>&1; then act=update-oidc; else act=create-oidc; fi
gcloud iam workload-identity-pools providers $act sodam-notify --project=$P --location=global \
  --workload-identity-pool=github --issuer-uri=https://token.actions.githubusercontent.com \
  --attribute-mapping="$MAP" --attribute-condition="$COND"
gcloud iam service-accounts add-iam-policy-binding $SA --project=$P --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/$POOL/attribute.repository_id/$REPO_ID" --condition=None >/dev/null

[ "$NUM" = 720448762683 ] || echo "주의: 프로젝트 번호가 server.yml 과 달라요 ($NUM)"
echo '✅ 설정 끝! 5분쯤 뒤부터 쓸 수 있어요.'
