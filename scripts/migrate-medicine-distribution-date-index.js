require('dotenv').config({ path: ['.env.local', '.env'] });

const mongoose = require('mongoose');
const MedicineDistribution = require('../model/medicinedistribution');

async function migrateMedicineDistributionDateIndex() {
  const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/aes';
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });

  try {
    const collection = mongoose.connection.collection(MedicineDistribution.collection.name);
    const collectionExists = await mongoose.connection.db
      .listCollections({ name: MedicineDistribution.collection.name }, { nameOnly: true })
      .hasNext();

    if (!collectionExists) {
      await mongoose.connection.db.createCollection(MedicineDistribution.collection.name);
    }

    const indexes = await collection.indexes();
    const legacyIndex = indexes.find((index) =>
      index.unique === true &&
      index.key.medicineId === 1 &&
      index.key.studentId === 1 &&
      Object.keys(index.key).length === 2
    );

    if (legacyIndex) {
      await collection.dropIndex(legacyIndex.name);
      console.log(`Dropped legacy index ${legacyIndex.name}.`);
    }

    const dateIndex = MedicineDistribution.schema.indexes().find(([keys]) =>
      keys.medicineId === 1 &&
      keys.studentId === 1 &&
      keys.distributionDate === 1
    );
    if (!dateIndex) {
      throw new Error('Date-based medicine distribution index is missing from the schema.');
    }

    await collection.createIndex(dateIndex[0], dateIndex[1]);
    console.log('Created the medicine, student, and distribution date index.');
  } finally {
    await mongoose.disconnect();
  }
}

migrateMedicineDistributionDateIndex().catch((error) => {
  console.error('Unable to migrate medicine distribution date index:', error);
  process.exitCode = 1;
});
