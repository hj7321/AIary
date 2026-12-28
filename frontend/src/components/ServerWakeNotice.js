"use client";

import { useSyncExternalStore } from "react";
import { isWaking, subscribeWaking } from "@/lib/serverWake.mjs";

export default function ServerWakeNotice() {
  const waking = useSyncExternalStore(subscribeWaking, isWaking, () => false);

  // 스크린 리더가 내용 변화를 읽을 수 있도록 영역은 항상 남겨 둔다.
  return (
    <div className="server-wake" role="status">
      {waking && (
        <p>
          <strong>서버를 깨우는 중이에요</strong>
          <span>한동안 접속이 없어 쉬고 있었어요. 최대 1분 정도 걸려요.</span>
        </p>
      )}
    </div>
  );
}
