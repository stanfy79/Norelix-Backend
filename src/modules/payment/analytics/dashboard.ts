import { Request, Response } from "express";
import httpStatus from 'http-status';
import { PaymentIntent } from "../../../database/models/payment/payment.model";
import { logger } from "../../../utils/logger";

const SUCCESSFUL_STATUSES = ["CONFIRMED", "COMPLETED"];
const TOKEN_DECIMALS = 6;

const parseDate = (value: unknown) => {
  if (typeof value !== "string") return undefined;

  const parsedDate = new Date(value);
  return Number.isNaN(parsedDate.getTime()) ? undefined : parsedDate;
};

const getDateRange = (req: Request) => {
  const from = parseDate(req.query.from);
  const to = parseDate(req.query.to);

  if (!from && !to) return undefined;

  return {
    ...(from ? { $gte: from } : {}),
    ...(to ? { $lte: to } : {}),
  };
};

export async function getBusinessAnalytics(req: Request, res: Response) {
  try {
    const businessIdHeader = req.headers["x-business-id"];
    const businessId = Array.isArray(businessIdHeader)
      ? businessIdHeader[0]
      : businessIdHeader;

    if (!businessId?.trim()) {
      return res.status(httpStatus.BAD_REQUEST).json({
        error: "Business ID is required",
      });
    }

    const createdAt = getDateRange(req);
    const matchStage = {
      businessId: businessId.trim(),
      ...(createdAt ? { createdAt } : {}),
    };

    const [analytics] = await PaymentIntent.aggregate([
      { $match: matchStage },
      {
        $addFields: {
          amountDecimal: { $toDecimal: "$amount" },
          isSuccessful: { $in: ["$status", SUCCESSFUL_STATUSES] },
          isFailed: { $eq: ["$status", "FAILED"] },
        },
      },
      {
        $facet: {
          summary: [
            {
              $group: {
                _id: null,
                totalPayments: { $sum: 1 },
                totalVolumeRaw: { $sum: "$amountDecimal" },
                averagePaymentRaw: { $avg: "$amountDecimal" },
                successfulPayments: {
                  $sum: { $cond: ["$isSuccessful", 1, 0] },
                },
                successfulVolumeRaw: {
                  $sum: { $cond: ["$isSuccessful", "$amountDecimal", 0] },
                },
                failedPayments: {
                  $sum: { $cond: ["$isFailed", 1, 0] },
                },
                pendingPayments: {
                  $sum: { $cond: [{ $eq: ["$status", "PENDING"] }, 1, 0] },
                },
                processingPayments: {
                  $sum: { $cond: [{ $eq: ["$status", "PROCESSING"] }, 1, 0] },
                },
                expiredPayments: {
                  $sum: { $cond: [{ $eq: ["$status", "EXPIRED"] }, 1, 0] },
                },
              },
            },
            {
              $project: {
                _id: 0,
                totalPayments: 1,
                successfulPayments: 1,
                failedPayments: 1,
                pendingPayments: 1,
                processingPayments: 1,
                expiredPayments: 1,
                successRate: {
                  $cond: [
                    { $eq: ["$totalPayments", 0] },
                    0,
                    {
                      $round: [
                        {
                          $multiply: [
                            { $divide: ["$successfulPayments", "$totalPayments"] },
                            100,
                          ],
                        },
                        2,
                      ],
                    },
                  ],
                },
                failureRate: {
                  $cond: [
                    { $eq: ["$totalPayments", 0] },
                    0,
                    {
                      $round: [
                        {
                          $multiply: [
                            { $divide: ["$failedPayments", "$totalPayments"] },
                            100,
                          ],
                        },
                        2,
                      ],
                    },
                  ],
                },
                totalVolume: {
                  raw: { $toString: "$totalVolumeRaw" },
                  display: {
                    $toString: {
                      $round: [
                        { $divide: ["$totalVolumeRaw", 10 ** TOKEN_DECIMALS] },
                        2,
                      ],
                    },
                  },
                },
                successfulVolume: {
                  raw: { $toString: "$successfulVolumeRaw" },
                  display: {
                    $toString: {
                      $round: [
                        { $divide: ["$successfulVolumeRaw", 10 ** TOKEN_DECIMALS] },
                        2,
                      ],
                    },
                  },
                },
                averagePayment: {
                  raw: { $toString: "$averagePaymentRaw" },
                  display: {
                    $toString: {
                      $round: [
                        { $divide: ["$averagePaymentRaw", 10 ** TOKEN_DECIMALS] },
                        2,
                      ],
                    },
                  },
                },
              },
            },
          ],
          byStatus: [
            {
              $group: {
                _id: "$status",
                count: { $sum: 1 },
                volumeRaw: { $sum: "$amountDecimal" },
              },
            },
            {
              $project: {
                _id: 0,
                status: "$_id",
                count: 1,
                volume: {
                  raw: { $toString: "$volumeRaw" },
                  display: {
                    $toString: {
                      $round: [
                        { $divide: ["$volumeRaw", 10 ** TOKEN_DECIMALS] },
                        2,
                      ],
                    },
                  },
                },
              },
            },
            { $sort: { count: -1 } },
          ],
          byMethod: [
            {
              $group: {
                _id: "$method",
                count: { $sum: 1 },
                volumeRaw: { $sum: "$amountDecimal" },
              },
            },
            {
              $project: {
                _id: 0,
                method: "$_id",
                count: 1,
                volume: {
                  raw: { $toString: "$volumeRaw" },
                  display: {
                    $toString: {
                      $round: [
                        { $divide: ["$volumeRaw", 10 ** TOKEN_DECIMALS] },
                        2,
                      ],
                    },
                  },
                },
              },
            },
            { $sort: { count: -1 } },
          ],
          byToken: [
            {
              $group: {
                _id: "$token",
                count: { $sum: 1 },
                volumeRaw: { $sum: "$amountDecimal" },
              },
            },
            {
              $project: {
                _id: 0,
                token: "$_id",
                count: 1,
                volume: {
                  raw: { $toString: "$volumeRaw" },
                  display: {
                    $toString: {
                      $round: [
                        { $divide: ["$volumeRaw", 10 ** TOKEN_DECIMALS] },
                        2,
                      ],
                    },
                  },
                },
              },
            },
            { $sort: { count: -1 } },
          ],
          dailyTrend: [
            {
              $group: {
                _id: {
                  $dateToString: {
                    format: "%Y-%m-%d",
                    date: "$createdAt",
                  },
                },
                totalPayments: { $sum: 1 },
                successfulPayments: {
                  $sum: { $cond: ["$isSuccessful", 1, 0] },
                },
                failedPayments: {
                  $sum: { $cond: ["$isFailed", 1, 0] },
                },
                volumeRaw: { $sum: "$amountDecimal" },
                successfulVolumeRaw: {
                  $sum: { $cond: ["$isSuccessful", "$amountDecimal", 0] },
                },
              },
            },
            {
              $project: {
                _id: 0,
                date: "$_id",
                totalPayments: 1,
                successfulPayments: 1,
                failedPayments: 1,
                volume: {
                  raw: { $toString: "$volumeRaw" },
                  display: {
                    $toString: {
                      $round: [
                        { $divide: ["$volumeRaw", 10 ** TOKEN_DECIMALS] },
                        2,
                      ],
                    },
                  },
                },
                successfulVolume: {
                  raw: { $toString: "$successfulVolumeRaw" },
                  display: {
                    $toString: {
                      $round: [
                        { $divide: ["$successfulVolumeRaw", 10 ** TOKEN_DECIMALS] },
                        2,
                      ],
                    },
                  },
                },
              },
            },
            { $sort: { date: 1 } },
          ],
        },
      },
      {
        $project: {
          summary: {
            $ifNull: [
              { $arrayElemAt: ["$summary", 0] },
              {
                totalPayments: 0,
                successfulPayments: 0,
                failedPayments: 0,
                pendingPayments: 0,
                processingPayments: 0,
                expiredPayments: 0,
                successRate: 0,
                failureRate: 0,
                totalVolume: { raw: "0", display: "0" },
                successfulVolume: { raw: "0", display: "0" },
                averagePayment: { raw: "0", display: "0" },
              },
            ],
          },
          byStatus: 1,
          byMethod: 1,
          byToken: 1,
          dailyTrend: 1,
          recentPayments: 1,
        },
      },
    ]);

    return res.status(httpStatus.OK).json({
      success: true,
      data: {
        businessId: businessId.trim(),
        tokenDecimals: TOKEN_DECIMALS,
        filters: {
          from: createdAt?.$gte,
          to: createdAt?.$lte,
        },
        ...analytics,
      },
    });
  } catch (error: unknown) {
    logger.error("payment.analytics.failed", { error });
    return res.status(500).json({
      error: "Failed to fetch business payment history",
    });
  }
}
