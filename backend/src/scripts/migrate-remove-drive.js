/**
 * Migration Script: Remove Google Drive fields from existing posts
 * 
 * This script:
 * 1. Renames driveDownloadUrl → downloadUrl for all files in all posts
 * 2. Renames driveId → cloudinaryOriginalId (set to empty since originals weren't on Cloudinary)
 * 3. Removes the old Drive-specific fields
 * 4. Drops the DriveAccount collection
 * 5. Removes driveAccountId from all Section documents
 * 
 * Usage: node backend/src/scripts/migrate-remove-drive.js
 */

import 'dotenv/config';
import mongoose from 'mongoose';

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/notesshare';

async function migrate() {
  console.log('Connecting to MongoDB...');
  await mongoose.connect(MONGODB_URI);
  console.log('Connected.\n');

  const db = mongoose.connection.db;

  // ── 1. Migrate Post.files: driveDownloadUrl → downloadUrl, driveId → cloudinaryOriginalId ──
  const postsCollection = db.collection('posts');
  const postsWithDriveData = await postsCollection.countDocuments({
    'files.driveId': { $exists: true },
  });
  console.log(`Found ${postsWithDriveData} posts with Drive fields in files.`);

  if (postsWithDriveData > 0) {
    // Use aggregation pipeline update to rename fields within array elements
    const result = await postsCollection.updateMany(
      { 'files.driveId': { $exists: true } },
      [
        {
          $set: {
            files: {
              $map: {
                input: '$files',
                as: 'f',
                in: {
                  $mergeObjects: [
                    '$$f',
                    {
                      // Copy driveDownloadUrl to downloadUrl (if not already set)
                      downloadUrl: {
                        $ifNull: ['$$f.downloadUrl', { $ifNull: ['$$f.driveDownloadUrl', ''] }],
                      },
                      // Set cloudinaryOriginalId to empty (originals were never on Cloudinary)
                      cloudinaryOriginalId: {
                        $ifNull: ['$$f.cloudinaryOriginalId', ''],
                      },
                    },
                  ],
                },
              },
            },
          },
        },
      ]
    );
    console.log(`  Updated ${result.modifiedCount} posts: copied driveDownloadUrl → downloadUrl`);

    // Remove old fields from the files array elements
    const removeResult = await postsCollection.updateMany(
      {},
      {
        $unset: {
          'files.$[].driveId': '',
          'files.$[].driveDownloadUrl': '',
        },
      }
    );
    console.log(`  Removed driveId and driveDownloadUrl fields from ${removeResult.modifiedCount} posts`);
  }

  // ── 2. Drop the DriveAccount collection ──
  try {
    const collections = await db.listCollections({ name: 'driveaccounts' }).toArray();
    if (collections.length > 0) {
      await db.dropCollection('driveaccounts');
      console.log('\nDropped "driveaccounts" collection.');
    } else {
      console.log('\n"driveaccounts" collection does not exist — skipping.');
    }
  } catch (err) {
    console.warn('Could not drop driveaccounts collection:', err.message);
  }

  // ── 3. Remove driveAccountId from all Section documents ──
  const sectionsCollection = db.collection('sections');
  const sectionsResult = await sectionsCollection.updateMany(
    { driveAccountId: { $exists: true } },
    { $unset: { driveAccountId: '' } }
  );
  console.log(`Removed driveAccountId from ${sectionsResult.modifiedCount} sections.`);

  // ── Done ──
  console.log('\n✅ Migration complete. Google Drive has been fully removed from the database.');
  await mongoose.disconnect();
  process.exit(0);
}

migrate().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
