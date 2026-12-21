import { installBigIntStandIn } from "bloom-reader-lite-shared/dist/util/bigIntStandIn";

// main.tsx imports this module first, so it runs before any module that imports Zod.
installBigIntStandIn(window as { BigInt?: unknown });
