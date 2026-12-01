/**
 * migrate.js — One-time idempotent migration from db.json → MongoDB Atlas
 *
 * Usage:
 *   Dry-run (default):  node backend/scripts/migrate.js
 *   Live migration:     node backend/scripts/migrate.js --run
 *
 * Safety guarantees:
 *   - Uses updateOne with { upsert: true } on _id — never duplicates records.
 *   - Existing MongoDB documents are NEVER overwritten (uses $setOnInsert).
 *   - db.json and its backup are never touched.
 *   - Passwords are copied byte-for-byte; no re-hashing.
 *   - All existing string IDs are preserved as MongoDB _id values.
 */

'use strict';

const path   = require('path');
const fs     = require('fs');
const dns    = require('dns');

// ── Load env before requiring mongoose ────────────────────────────────────────
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

// ── Use Google DNS so SRV lookups work on this network ────────────────────────
dns.setServers(['8.8.8.8', '8.8.4.4']);

const mongoose = require('mongoose');

// ── Models ────────────────────────────────────────────────────────────────────
const User         = require('../models/User');
const Tweet        = require('../models/Tweet');
const Message      = require('../models/Message');
const Notification = require('../models/Notification');
const List         = require('../models/List');
const Community    = require('../models/Community');
const Call         = require('../models/Call');
const History      = require('../models/History');

// ── Parse args ────────────────────────────────────────────────────────────────
const DRY_RUN = !process.argv.includes('--run');

// ── Load db.json ──────────────────────────────────────────────────────────────
const DB_PATH = path.join(__dirname, '..', 'data', 'db.json');
if (!fs.existsSync(DB_PATH)) {
  console.error('❌ db.json not found at:', DB_PATH);
  process.exit(1);
}
const db = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Map a db.json record to a Mongoose document shape.
 * Uses record.id as the MongoDB _id.
 */
function toMongoDoc(record, extraFields = {}) {
  const { id, ...rest } = record;
  return { _id: id, ...rest, ...extraFields };
}

/**
 * Run an idempotent upsert for a single collection.
 *
 * In dry-run mode:
 *   - Counts how many _ids already exist in MongoDB.
 *   - Reports: toInsert, toSkip (already exists), and validates each record.
 *
 * In live mode:
 *   - Uses updateOne({ _id }, { $setOnInsert: doc }, { upsert: true }).
 *   - Records that already exist are SKIPPED (not overwritten).
 *   - Reports inserted, skipped, and any errors per record.
 *
 * @param {string}   label        - Human-readable collection name
 * @param {Model}    Model        - Mongoose model
 * @param {Array}    records      - Raw records from db.json
 * @param {Function} transform    - Maps a raw record → Mongoose doc shape
 * @param {Function} [validate]   - Optional: returns null or an error string
 */
async function migrateCollection(label, Model, records, transform, validate) {
  const separator = '─'.repeat(60);
  console.log(`\n${separator}`);
  console.log(`📦  ${label}  (${records.length} records in db.json)`);
  console.log(separator);

  if (records.length === 0) {
    console.log('   ⏭  No records — skipping.');
    return { total: 0, toInsert: 0, toSkip: 0, errors: 0 };
  }

  // Build docs array and validate each
  const docs = [];
  const validationErrors = [];
  for (const record of records) {
    const doc = transform(record);
    if (!doc._id) {
      validationErrors.push(`  ⚠ Record missing id field: ${JSON.stringify(record).substring(0, 80)}`);
      continue;
    }
    if (validate) {
      const err = validate(doc);
      if (err) { validationErrors.push(`  ⚠ [${doc._id}] ${err}`); continue; }
    }
    docs.push(doc);
  }

  if (validationErrors.length > 0) {
    console.log('   Validation warnings:');
    validationErrors.forEach(e => console.log(e));
  }

  const ids = docs.map(d => d._id);

  // Check which IDs already exist in MongoDB
  const existingIds = await Model.find({ _id: { $in: ids } }).select('_id').lean();
  const existingSet = new Set(existingIds.map(d => String(d._id)));

  const toInsert = docs.filter(d => !existingSet.has(String(d._id)));
  const toSkip   = docs.filter(d =>  existingSet.has(String(d._id)));

  console.log(`   📊  Total in db.json : ${records.length}`);
  console.log(`   ✅  Will INSERT       : ${toInsert.length}`);
  console.log(`   ⏭   Will SKIP        : ${toSkip.length}  (already in MongoDB)`);
  if (validationErrors.length) {
    console.log(`   ⚠   Validation errors: ${validationErrors.length}  (will not be migrated)`);
  }

  if (toSkip.length > 0 && DRY_RUN) {
    console.log('\n   Already-existing IDs (will be skipped):');
    toSkip.forEach(d => console.log(`     - ${d._id}`));
  }

  if (!DRY_RUN && toInsert.length > 0) {
    let inserted = 0;
    let skipped  = 0;
    let errors   = 0;

    for (const doc of toInsert) {
      try {
        const result = await Model.updateOne(
          { _id: doc._id },
          { $setOnInsert: doc },
          { upsert: true }
        );
        if (result.upsertedCount === 1) {
          inserted++;
        } else {
          // Document appeared between our check and upsert — safe to skip
          skipped++;
        }
      } catch (err) {
        errors++;
        console.error(`   ❌ Error inserting [${doc._id}]:`, err.message);
      }
    }

    console.log(`\n   ✔ Inserted : ${inserted}`);
    console.log(`   ⏭ Skipped  : ${skipped + toSkip.length}`);
    if (errors) console.log(`   ❌ Errors  : ${errors}`);
    return { total: records.length, toInsert: inserted, toSkip: skipped + toSkip.length, errors };
  }

  return { total: records.length, toInsert: toInsert.length, toSkip: toSkip.length, errors: 0 };
}

// ── Transformers ──────────────────────────────────────────────────────────────

function transformUser(r) {
  return {
    _id:                 r.id,
    username:            r.username,
    name:                r.name,
    email:               r.email,
    password:            r.password,            // bcrypt hash — never re-hashed
    bio:                 r.bio          ?? '',
    followers:           r.followers    ?? [],
    following:           r.following    ?? [],
    bookmarks:           r.bookmarks    ?? [],
    isPrivate:           r.isPrivate    ?? false,
    discoverable:        r.discoverable ?? true,
    allowDirectMessages: r.allowDirectMessages ?? true,
    emailNotifications:  r.emailNotifications  ?? true,
    qualityFilter:       r.qualityFilter ?? false,
    blockedUsers:        r.blockedUsers  ?? [],
    mutedUsers:          r.mutedUsers    ?? [],
    createdAt:           r.createdAt    ? new Date(r.createdAt) : new Date(),
  };
}

function transformTweet(r) {
  return {
    _id:          r.id,
    authorId:     r.authorId,
    content:      r.content      ?? '',
    mediaUrl:     r.mediaUrl     ?? null,
    mediaType:    r.mediaType    ?? null,
    likes:        r.likes        ?? [],
    reposts:      r.reposts      ?? [],
    replies:      (r.replies     ?? []).map(rep => ({
      id:        rep.id,
      authorId:  rep.authorId,
      content:   rep.content,
      createdAt: rep.createdAt ? new Date(rep.createdAt) : new Date(),
    })),
    quoteTweetId: r.quoteTweetId ?? null,
    communityId:  r.communityId  ?? null,
    createdAt:    r.createdAt ? new Date(r.createdAt) : new Date(),
  };
}

function transformMessage(r) {
  return {
    _id:         r.id,
    senderId:    r.senderId,
    recipientId: r.recipientId,
    content:     r.content,
    read:        r.read ?? false,
    createdAt:   r.createdAt ? new Date(r.createdAt) : new Date(),
  };
}

function transformNotification(r) {
  return {
    _id:       r.id,
    userId:    r.userId,
    actorId:   r.actorId,
    type:      r.type,
    tweetId:   r.tweetId   ?? null,
    read:      r.read      ?? false,
    createdAt: r.createdAt ? new Date(r.createdAt) : new Date(),
  };
}

function transformList(r) {
  return {
    _id:         r.id,
    name:        r.name,
    description: r.description ?? '',
    isPrivate:   r.isPrivate   ?? false,
    ownerId:     r.ownerId,
    memberIds:   r.memberIds   ?? [],
    followerIds: r.followerIds ?? [],
    pinnedBy:    r.pinnedBy    ?? [],
    createdAt:   r.createdAt ? new Date(r.createdAt) : new Date(),
  };
}

function transformCommunity(r) {
  return {
    _id:         r.id,
    name:        r.name,
    topic:       r.topic       ?? 'General',
    description: r.description ?? '',
    adminId:     r.adminId     ?? null,
    memberIds:   r.memberIds   ?? [],
    createdAt:   r.createdAt ? new Date(r.createdAt) : new Date(),
  };
}

function transformCall(r) {
  return {
    _id:             r.id,
    callerId:        r.callerId,
    calleeId:        r.calleeId,
    type:            r.type            ?? 'audio',
    status:          r.status          ?? 'active',
    durationSeconds: r.durationSeconds ?? 0,
    createdAt:       r.createdAt ? new Date(r.createdAt) : new Date(),
  };
}

function transformHistory(r) {
  return {
    _id:       r.id,
    userId:    r.userId,
    type:      r.type,
    targetId:  r.targetId  ?? '',
    title:     r.title,
    subtitle:  r.subtitle  ?? '',
    visitedAt: r.visitedAt ? new Date(r.visitedAt) : new Date(),
  };
}

// ── Validators ────────────────────────────────────────────────────────────────

function validateUser(doc) {
  if (!doc.username) return 'missing username';
  if (!doc.email)    return 'missing email';
  if (!doc.password) return 'missing password';
  if (!doc.name)     return 'missing name';
  return null;
}

function validateTweet(doc) {
  if (!doc.authorId) return 'missing authorId';
  return null;
}

function validateMessage(doc) {
  if (!doc.senderId)    return 'missing senderId';
  if (!doc.recipientId) return 'missing recipientId';
  if (!doc.content)     return 'missing content';
  return null;
}

function validateNotification(doc) {
  if (!doc.userId)  return 'missing userId';
  if (!doc.actorId) return 'missing actorId';
  if (!doc.type)    return 'missing type';
  return null;
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  const mode = DRY_RUN ? 'DRY-RUN (no data written)' : 'LIVE MIGRATION';

  console.log('\n' + '═'.repeat(60));
  console.log(`  Twitter Clone — MongoDB Migration Script`);
  console.log(`  Mode: ${mode}`);
  console.log('═'.repeat(60));
  console.log(`  db.json path : ${DB_PATH}`);
  console.log(`  Timestamp    : ${new Date().toISOString()}`);
  if (DRY_RUN) {
    console.log('\n  ⚠  This is a DRY RUN. No data will be written.');
    console.log('     Run with --run to perform the actual migration.');
  }

  // Connect
  console.log('\n  Connecting to MongoDB Atlas...');
  await mongoose.connect(process.env.MONGODB_URI, {
    serverSelectionTimeoutMS: 15000,
  });
  console.log('  ✅ Connected to MongoDB Atlas');

  const results = {};

  // ── Collections ──────────────────────────────────────────────────────────────
  results.users = await migrateCollection(
    'Users', User, db.users || [], transformUser, validateUser
  );

  results.tweets = await migrateCollection(
    'Tweets', Tweet, db.tweets || [], transformTweet, validateTweet
  );

  results.messages = await migrateCollection(
    'Messages', Message, db.messages || [], transformMessage, validateMessage
  );

  results.notifications = await migrateCollection(
    'Notifications', Notification, db.notifications || [],
    transformNotification, validateNotification
  );

  results.lists = await migrateCollection(
    'Lists', List, db.lists || [], transformList, null
  );

  results.communities = await migrateCollection(
    'Communities', Community, db.communities || [], transformCommunity, null
  );

  results.calls = await migrateCollection(
    'Calls', Call, db.calls || [], transformCall, null
  );

  results.history = await migrateCollection(
    'History', History, db.history || [], transformHistory, null
  );

  // ── Summary ──────────────────────────────────────────────────────────────────
  const totalDb      = Object.values(results).reduce((s, r) => s + r.total, 0);
  const totalInsert  = Object.values(results).reduce((s, r) => s + r.toInsert, 0);
  const totalSkip    = Object.values(results).reduce((s, r) => s + r.toSkip, 0);
  const totalErrors  = Object.values(results).reduce((s, r) => s + r.errors, 0);

  console.log('\n' + '═'.repeat(60));
  console.log('  SUMMARY');
  console.log('═'.repeat(60));
  console.log(`  ${'Collection'.padEnd(16)} ${'db.json'.padStart(8)} ${'Insert'.padStart(8)} ${'Skip'.padStart(8)} ${'Errors'.padStart(8)}`);
  console.log('  ' + '─'.repeat(56));
  for (const [col, r] of Object.entries(results)) {
    console.log(
      `  ${col.padEnd(16)} ${String(r.total).padStart(8)} ${String(r.toInsert).padStart(8)} ${String(r.toSkip).padStart(8)} ${String(r.errors).padStart(8)}`
    );
  }
  console.log('  ' + '─'.repeat(56));
  console.log(
    `  ${'TOTAL'.padEnd(16)} ${String(totalDb).padStart(8)} ${String(totalInsert).padStart(8)} ${String(totalSkip).padStart(8)} ${String(totalErrors).padStart(8)}`
  );
  console.log('═'.repeat(60));

  if (DRY_RUN) {
    console.log('\n  ✅ Dry-run complete. No data was written.');
    console.log('  👉  Approve and then run:  node backend/scripts/migrate.js --run');
  } else {
    if (totalErrors === 0) {
      console.log('\n  ✅ Migration complete — all records inserted successfully.');
    } else {
      console.log(`\n  ⚠  Migration finished with ${totalErrors} error(s). Check output above.`);
    }
    console.log('  db.json and its backup are unchanged.');
  }

  await mongoose.disconnect();
  console.log('  Disconnected from MongoDB Atlas.\n');
}

main().catch(err => {
  console.error('\n❌ Migration failed:', err.message);
  mongoose.disconnect();
  process.exit(1);
});
