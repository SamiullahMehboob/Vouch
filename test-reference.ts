import { buildAllowlistTree, refHash, hashReference } from "@dl/shared";

function test() {
    const refs = ["TRACK-1001", " Track 2002  "];
    const tree = buildAllowlistTree(refs);

    const testCases = [
        { text: "track-1001", expect: true },
        { text: " TRACK-1001 ", expect: true },
        { text: "track 2002", expect: true },
        { text: "TRACK-2002", expect: false }, // different text
        { text: "", expect: false }
    ];

    let passed = 0;
    for (const tc of testCases) {
        try {
            const proof = tree.proofFor(tc.text);
            if (tc.expect) passed++;
            else console.error(`Failed: expected ${tc.text} to be rejected`);
        } catch (e: any) {
            if (!tc.expect) passed++;
            else console.error(`Failed: expected ${tc.text} to be allowed, got ${e.message}`);
        }
    }
    console.log(`${passed}/${testCases.length} tests passed`);
}
test();