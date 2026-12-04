# 已移出的叶子域
搬移日期：2026-12-05
来源路径：
- backend/internal/poselibrary
- backend/internal/inspirations
- backend/internal/app/pose_library_bridge.go
- backend/internal/app/inspiration_feed_bridge.go
- backend/internal/service/aliases_pose_library.go
- backend/internal/service/aliases_inspiration_feed.go
- backend/internal/handler/pose_library.go
- backend/internal/handler/inspiration_feed.go
回滚方式：git revert 票 01-10 的提交（包、bridge、别名、handler、路由注册同 commit 移除）
