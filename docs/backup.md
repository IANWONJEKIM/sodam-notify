# 데이터 백업 (Firestore)

원제님 결정(2026-12-11): 앱 데이터(Firestore)를 구글이 자동으로 백업해요.

- **매일 백업**: 7일 보관 → 지난 일주일 중 아무 날로 되돌릴 수 있어요.
- **매주(일요일) 백업**: 8주 보관 → 문제를 늦게 알아챘을 때를 위한 것이에요.
- 사진·파일(Storage)은 이 백업에 들어가지 않아요. 채팅 사진은 90일 뒤 지워지는 규칙이 원래 있어요.
- 비용: 저장한 양만큼만 들어요. 지금 데이터 크기로는 한 달에 몇십~몇백 원 정도예요.

## 처음 한 번 걸기 (원제님이 소담 폴더에서)

```
npx firebase firestore:backups:schedules:create --recurrence DAILY --retention 7d
npx firebase firestore:backups:schedules:create --recurrence WEEKLY --day-of-week SUNDAY --retention 56d
```

확인: `npx firebase firestore:backups:schedules:list` · 만들어진 백업: `npx firebase firestore:backups:list`

## 되돌리기 (문제가 생겼을 때)

백업은 **지금 데이터베이스를 덮어쓰지 않고, 새 데이터베이스로** 풀어요. 그래서 되돌리기는 꼭 Claude와 같이 해요.

1. `npx firebase firestore:backups:list` 로 되돌릴 날의 백업 이름(projects/…/backups/…)을 찾아요.
2. 새 데이터베이스로 풀기: `npx firebase firestore:databases:restore -d restore-날짜 -b 백업이름`
3. 풀린 데이터베이스에서 필요한 문서만 골라 원래 (default)로 옮겨요. 통째로 바꾸지 않아요(그 사이 새로 쌓인 대화가 사라지니까).
4. 다 쓰면 풀었던 데이터베이스는 지워요(돈이 계속 나가요).
