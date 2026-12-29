import assert from "node:assert/strict";
import { after, before, mock, test } from "node:test";
import type { AddressInfo } from "node:net";
import jwt from "jsonwebtoken";
import { io as connect, type Socket } from "socket.io-client";

process.env.JWT_SECRET = "test-secret";
const { server, io, emitToUser, removeUserFromGroupRoom } = await import(
  "../src/lib/socket.js"
);
const { default: Group } = await import("../src/models/group.model.js");

const GROUP = "665000000000000000000001";
const open: Socket[] = [];

const client = (userId?: string, secret = "test-secret", query = {}) => {
  const headers = userId
    ? { cookie: `jwt=${jwt.sign({ userId }, secret)}` }
    : undefined;
  const socket = connect(
    `http://localhost:${(server.address() as AddressInfo).port}`,
    { extraHeaders: headers, query, forceNew: true, reconnection: false }
  );
  open.push(socket);
  return socket;
};
const once = (s: Socket, event: string) =>
  new Promise<any>((resolve) => s.once(event, resolve));
const wait = (ms = 80) => new Promise((r) => setTimeout(r, ms));

before(async () => {
  mock.method(Group, "exists", async (q: { members: string }) =>
    q.members === "alice" ? { _id: GROUP } : null
  );
  await new Promise<void>((r) => server.listen(0, r));
});
after(async () => {
  open.forEach((s) => s.disconnect());
  await io.close();
});

test("rejects a socket with no session cookie", async () => {
  const err = await once(client(), "connect_error");
  assert.equal(err.message, "Unauthorized");
});

test("rejects a cookie signed with another secret", async () => {
  const err = await once(client("alice", "forged"), "connect_error");
  assert.equal(err.message, "Unauthorized");
});

test("ignores a userId claimed in the query string", async () => {
  const mallory = client("mallory", "test-secret", { userId: "alice" });
  await once(mallory, "connect");
  const received: unknown[] = [];
  mallory.on("newMessage", (m) => received.push(m));
  emitToUser("alice", "newMessage", { text: "private" });
  await wait();
  assert.deepEqual(received, []);
});

test("delivers to every open tab of a user", async () => {
  const [a, b] = [client("carol"), client("carol")];
  await Promise.all([once(a, "connect"), once(b, "connect")]);
  const both = Promise.all([once(a, "newMessage"), once(b, "newMessage")]);
  emitToUser("carol", "newMessage", { text: "hi" });
  assert.deepEqual(await both, [{ text: "hi" }, { text: "hi" }]);
});

test("only members receive group messages, until they are removed", async () => {
  const [alice, mallory] = [client("alice"), client("mallory")];
  await Promise.all([once(alice, "connect"), once(mallory, "connect")]);
  const got: string[] = [];
  alice.on("newGroupMessage", () => got.push("alice"));
  mallory.on("newGroupMessage", () => got.push("mallory"));
  alice.emit("join_group", { groupId: GROUP });
  mallory.emit("join_group", { groupId: GROUP });
  await wait();
  io.to(GROUP).emit("newGroupMessage", {});
  await wait();
  assert.deepEqual(got, ["alice"]);

  removeUserFromGroupRoom("alice", GROUP);
  io.to(GROUP).emit("newGroupMessage", {});
  await wait();
  assert.deepEqual(got, ["alice"]);
});
