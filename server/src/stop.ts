import { stopNerdgram } from "./stopChannel.js";

/** `npm stop`, and the first half of `npm restart`. */
const wanted = Number(process.env.PORT?.trim() || Number.NaN);
stopNerdgram({ say: (line) => console.log(line), port: Number.isInteger(wanted) ? wanted : null })
  .then((code) => process.exit(code))
  .catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
