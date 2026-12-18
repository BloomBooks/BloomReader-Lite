import { IBloomReaderLiteApi } from "@shared/api";
import { expect, test, vi } from "vite-plus/test";
import { handleMessageReceived } from "../../../shared/src/handleMessageReceived";

test.each(["backButtonClicked", "go_home"] as const)(
    "%s shows the book list",
    (messageType) => {
        const showBookList = vi.fn();
        handleMessageReceived({ messageType }, {
            showBookList,
        } as Partial<IBloomReaderLiteApi> as IBloomReaderLiteApi);
        expect(showBookList).toHaveBeenCalledOnce();
    }
);
