// Firestore security rules tests. Run: cd rules-tests && npm install && npm test  (needs Java)
import { readFileSync } from 'node:fs'
import { after, before, beforeEach, test } from 'node:test'
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { arrayUnion, collection, deleteField, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore'

let env
const alice = { uid: 'alice', email: 'alice@example.com' }
const bob = { uid: 'bob', email: 'bob@example.com' }
const eve = { uid: 'eve', email: 'eve@example.com' }
const as = (u) => env.authenticatedContext(u.uid, { email: u.email, email_verified: true }).firestore()

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-journeys',
    firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
  })
})
after(() => env.cleanup())
beforeEach(() => env.clearFirestore())

const friendInvite = (from, toEmail) => ({
  type: 'friend', fromUid: from.uid, fromName: from.uid, fromEmail: from.email, fromPhotoURL: null,
  toEmail, toUid: null, toName: null, toPhotoURL: null, tripId: null, tripName: null,
  status: 'pending', participants: [from.uid],
})

const newTrip = (owner) => ({
  name: 'Lisbon', destination: 'Lisbon', description: '', startDate: '2027-05-01', endDate: '2027-05-07',
  journal: '', lat: null, lng: null, ownerUid: owner.uid, memberUids: [owner.uid],
  members: { [owner.uid]: { name: owner.uid, photoURL: null, email: owner.email } },
})

test('user lookup by email: get allowed, list denied, only own email writable', async () => {
  await assertSucceeds(setDoc(doc(as(alice), 'userLookup', alice.email), { uid: 'alice', displayName: 'A', photoURL: null }))
  await assertFails(setDoc(doc(as(eve), 'userLookup', alice.email), { uid: 'eve', displayName: 'E', photoURL: null }))
  await assertSucceeds(getDoc(doc(as(bob), 'userLookup', alice.email)))
  await assertFails(getDocs(collection(as(bob), 'userLookup')))
})

test('friend invite flow', async () => {
  const id = `friend_alice_${bob.email}`
  await assertFails(setDoc(doc(as(eve), 'invites', id), friendInvite(alice, bob.email))) // spoofing
  await assertFails(setDoc(doc(as(alice), 'invites', `friend_alice_x@y.com`), friendInvite(alice, bob.email))) // bad id
  await assertSucceeds(setDoc(doc(as(alice), 'invites', id), friendInvite(alice, bob.email)))
  await assertSucceeds(getDocs(query(collection(as(bob), 'invites'), where('toEmail', '==', bob.email))))
  await assertFails(getDoc(doc(as(eve), 'invites', id)))
  await assertFails(updateDoc(doc(as(eve), 'invites', id), { status: 'accepted', toUid: 'eve', participants: ['alice', 'eve'] }))
  await assertSucceeds(
    updateDoc(doc(as(bob), 'invites', id), { status: 'accepted', toUid: 'bob', toName: 'Bob', toPhotoURL: null, participants: ['alice', 'bob'] }),
  )
  await assertSucceeds(getDocs(query(collection(as(alice), 'invites'), where('participants', 'array-contains', 'alice'))))
  await assertSucceeds(getDocs(query(collection(as(bob), 'invites'), where('participants', 'array-contains', 'bob'))))
  await assertFails(setDoc(doc(as(alice), 'invites', id), friendInvite(alice, bob.email))) // can't reset accepted
})

test('trip membership, invites, joining and voting', async () => {
  const a = as(alice)
  await assertSucceeds(setDoc(doc(a, 'trips', 't1'), newTrip(alice)))
  await assertFails(setDoc(doc(as(eve), 'trips', 't2'), { ...newTrip(alice) }))
  await assertFails(getDoc(doc(as(bob), 'trips', 't1')))

  // Bob can't join without an invite
  const join = { memberUids: arrayUnion('bob'), 'members.bob': { name: 'Bob', photoURL: null, email: bob.email } }
  await assertFails(updateDoc(doc(as(bob), 'trips', 't1'), join))

  // Eve (not a member) can't send trip invites
  const inv = { ...friendInvite(alice, bob.email), type: 'trip', tripId: 't1', tripName: 'Lisbon' }
  await assertFails(setDoc(doc(as(eve), 'invites', `trip_t1_${bob.email}`), { ...inv, fromUid: 'eve', participants: ['eve'] }))
  await assertSucceeds(setDoc(doc(a, 'invites', `trip_t1_${bob.email}`), inv))

  // Eve can't use Bob's invite; Bob can join
  await assertFails(updateDoc(doc(as(eve), 'trips', 't1'), { memberUids: arrayUnion('eve') }))
  await assertSucceeds(updateDoc(doc(as(bob), 'trips', 't1'), join))
  // Joining can't smuggle other changes
  await assertFails(updateDoc(doc(as(bob), 'trips', 't1'), { ownerUid: 'bob' }))
  await assertSucceeds(getDoc(doc(as(bob), 'trips', 't1')))

  // Items + votes
  const item = { name: 'Time Out Market', category: 'restaurant', addedBy: 'bob', votes: { bob: 1 }, placeKey: 'p1', visited: false }
  await assertSucceeds(setDoc(doc(as(bob), 'trips/t1/items', 'i1'), item))
  await assertFails(setDoc(doc(as(eve), 'trips/t1/items', 'i2'), { ...item, addedBy: 'eve' }))
  await assertSucceeds(updateDoc(doc(a, 'trips/t1/items', 'i1'), { 'votes.alice': -1 }))
  await assertFails(updateDoc(doc(as(eve), 'trips/t1/items', 'i1'), { 'votes.eve': -1 }))

  // Bob can leave; can't remove Alice
  await assertFails(updateDoc(doc(as(bob), 'trips', 't1'), { memberUids: ['bob'], 'members.alice': deleteField() }))
  await assertSucceeds(updateDoc(doc(as(bob), 'trips', 't1'), { memberUids: ['alice'], 'members.bob': deleteField() }))
})

test('places and reviews', async () => {
  await assertSucceeds(setDoc(doc(as(alice), 'places', 'p1'), { name: 'Cafe', category: 'restaurant', createdBy: 'alice' }))
  await assertFails(setDoc(doc(as(eve), 'places', 'p1'), { name: 'Hacked', createdBy: 'eve' }))
  await assertSucceeds(setDoc(doc(as(bob), 'places/p1/reviews', 'bob_t1'), { uid: 'bob', rating: 5, text: 'Great' }))
  await assertFails(setDoc(doc(as(eve), 'places/p1/reviews', 'bob_t1'), { uid: 'eve', rating: 1, text: 'Bad' }))
  await assertFails(setDoc(doc(as(eve), 'places/p1/reviews', 'eve_x'), { uid: 'eve', rating: 9, text: '' }))
  await assertSucceeds(getDocs(collection(as(eve), 'places/p1/reviews')))
})
