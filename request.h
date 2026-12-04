#ifndef REQUEST_H
#define REQUEST_H

#include "food.h"

/*
 * request.h
 * ---------
 * Defines the Priority Queue (Binary Max-Heap) for food requests and the
 * food matching algorithm connecting FoodList donations with urgent requests.
 *
 * Design choice:
 *   Pending requests are stored in a Binary Max-Heap ordered by `urgency`
 *   (3 = Critical, 2 = High, 1 = Normal), with `id` (FIFO order) as a
 *   tie-breaker so equal-urgency requests are processed fairly.
 */

#define MAX_REQUESTS 100
#define REQ_NAME_LEN 64
#define REQ_CAT_LEN 32
#define REQ_LOC_LEN 80
#define REQ_PHONE_LEN 24

typedef enum {
    URGENCY_NORMAL = 1,
    URGENCY_HIGH = 2,
    URGENCY_CRITICAL = 3
} UrgencyLevel;

typedef enum {
    REQ_PENDING = 0,
    REQ_COMPLETED = 1
} RequestStatus;

/* Represents a single food request from an individual, shelter, or NGO */
typedef struct {
    int id;
    char requesterName[REQ_NAME_LEN];
    char organizationName[REQ_NAME_LEN];
    char contactNumber[REQ_PHONE_LEN];
    char foodItem[REQ_NAME_LEN];
    char category[REQ_CAT_LEN];
    int requiredQuantity;
    int fulfilledQuantity;
    int peopleCount;
    char location[REQ_LOC_LEN];
    int urgency;
    RequestStatus status;
    int matchedDonationId; /* ID of the last matched donation, or -1 if none */
} FoodRequest;

/* Priority Queue (Max-Heap) for pending requests + completed requests log */
typedef struct {
    FoodRequest heap[MAX_REQUESTS];
    int size;
    int nextId;
    FoodRequest completed[MAX_REQUESTS];
    int completedCount;
} RequestPriorityQueue;

/* Initializes an empty request priority queue and completed log */
void initRequestQueue(RequestPriorityQueue *pq);

/*
 * Adds a new food request into the Max-Heap priority queue.
 * Returns the assigned request ID (> 0) on success, or -1 if full/invalid.
 */
int addFoodRequest(
    RequestPriorityQueue *pq,
    const char *requesterName,
    const char *organizationName,
    const char *contactNumber,
    const char *foodItem,
    const char *category,
    int requiredQuantity,
    int peopleCount,
    const char *location,
    int urgency
);

/*
 * Removes and returns the highest-priority pending request from the heap.
 * Returns 1 on success, 0 if the queue is empty.
 */
int popHighestPriorityRequest(RequestPriorityQueue *pq, FoodRequest *outRequest);

/* Displays all pending requests in priority order without altering the heap */
void displayPendingRequests(const RequestPriorityQueue *pq);

/* Displays all completed requests */
void displayCompletedRequests(const RequestPriorityQueue *pq);

/*
 * Processes the single highest-priority pending request by attempting to match
 * it with available donations (prioritizing soonest-expiring food).
 * Returns 1 if the request was fully matched & completed, 0 otherwise.
 */
int processTopRequest(RequestPriorityQueue *pq, FoodList *foodList);

/*
 * Manually marks a pending request (by ID) as completed and moves it to
 * the completed log. Returns 1 if found and completed, 0 otherwise.
 */
int completeRequestById(RequestPriorityQueue *pq, int requestId);

/*
 * Runs the full matching algorithm: iterates through pending requests in
 * priority order and matches them against available donations ordered by
 * soonest expiry. Partially fulfilled requests remain queued for remaining qty.
 * Returns the number of requests fully completed during this run.
 */
int matchDonationsWithRequests(FoodList *foodList, RequestPriorityQueue *pq);

/* Helper returning a readable label for an urgency level */
const char *urgencyToString(int urgency);

#endif /* REQUEST_H */
