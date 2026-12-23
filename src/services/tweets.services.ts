import { TweetRequestBody } from '~/models/requests/Tweet.request'
import databaseService from './database.services'
import Tweet from '~/models/schemas/Twitter.schema'
import { Document, ObjectId, WithId } from 'mongodb'
import HashTag from '~/models/schemas/Hashtag.schema'
import { NotificationType, TweetAudience, TweetType } from '~/constants/enums'
import { ErrorWithStatus } from '~/models/Errors'
import Notification from '~/models/schemas/Notification.schema'
import { Media } from '~/models/Orther'
class TweetsService {
  async checkAndCreateHashtag(hashtags: string[]) {
    //tìm hashtag trong db, nếu có thì lấy, không thì tạo mới
    const hashtagDocuemts = await Promise.all(
      hashtags.map((hashtag) => {
        return databaseService.hashtag.findOneAndUpdate(
          { name: hashtag },
          { $setOnInsert: new HashTag({ name: hashtag }) },
          { upsert: true, returnDocument: 'after' }
        )
      })
    )
    return hashtagDocuemts.map((hashtag) => (hashtag.value as WithId<HashTag>)._id)
  }

  async createTweet(user_id: string, body: TweetRequestBody) {
    const hashtags = await this.checkAndCreateHashtag(body.hashtags)

    const result = await databaseService.tweets.insertOne(
      new Tweet({
        audience: body.audience,
        content: body.content,
        hashtags: hashtags as ObjectId[], //chỗ này chưa làm tạm thời để trống
        medias: body.medias,
        mentions: body.mentions,
        parent_id: body.parent_id,
        type: body.type,
        user_id: new ObjectId(user_id)
      })
    )

    const tweet = await databaseService.tweets.findOne({ _id: result.insertedId })
    return tweet
  }

  async increaseView(tweet_id: string, user_id?: string) {
    const inc = user_id ? { user_views: 1 } : { guest_views: 1 }
    const result = await databaseService.tweets.findOneAndUpdate(
      { _id: new ObjectId(tweet_id) },
      {
        $inc: inc,
        $currentDate: {
          updated_at: true
        }
      },
      {
        returnDocument: 'after',
        projection: {
          guest_views: 1,
          user_views: 1,
          updated_at: 1
        }
      }
    )
    return result.value as WithId<{
      guest_views: number
      user_views: number
      updated_at: Date
    }>
  }

  async getTweerChilrdren({
    tweet_id,
    tweet_type,
    limit,
    page,
    user_id
  }: {
    tweet_id: string
    tweet_type: TweetType
    limit: number
    page: number
    user_id: string
  }) {
    const tweetsComent = await databaseService.tweets
      .aggregate<Tweet>([
        {
          $match: {
            parent_id: new ObjectId(tweet_id),
            type: tweet_type
          }
        },
        {
          $lookup: {
            from: 'hashtags',
            localField: 'hashtags',
            foreignField: '_id',
            as: 'hashtags'
          }
        },
        {
          $lookup: {
            from: 'users',
            localField: 'mentions',
            foreignField: '_id',
            as: 'mentions'
          }
        },
        {
          $addFields: {
            mentions: {
              $map: {
                input: '$mentions',
                as: 'mention',
                in: {
                  _id: '$$mention._id',
                  name: '$$mention.name',
                  username: '$$mention.username',
                  email: '$$mention.email'
                }
              }
            }
          }
        },
        {
          $lookup: {
            from: 'bookmarks',
            localField: '_id',
            foreignField: 'tweet_id',
            as: 'bookmarks'
          }
        },
        {
          $lookup: {
            from: 'likes',
            localField: '_id',
            foreignField: 'tweet_id',
            as: 'likes'
          }
        },
        {
          $lookup: {
            from: 'tweets',
            localField: '_id',
            foreignField: 'parent_id',
            as: 'tweet_children'
          }
        },
        {
          $addFields: {
            bookmarks: {
              $size: '$bookmarks'
            },
            likes: {
              $size: '$likes'
            },
            retweetCount: {
              $size: {
                $filter: {
                  input: '$tweet_children',
                  as: 'children',
                  cond: {
                    $eq: ['$$children.type', TweetType.Retweet]
                  }
                }
              }
            },
            CommentCount: {
              $size: {
                $filter: {
                  input: '$tweet_children',
                  as: 'children',
                  cond: {
                    $eq: ['$$children.type', TweetType.Comment]
                  }
                }
              }
            },
            QuoteCount: {
              $size: {
                $filter: {
                  input: '$tweet_children',
                  as: 'children',
                  cond: {
                    $eq: ['$$children.type', TweetType.QuoteTweet]
                  }
                }
              }
            }
          }
        },
        {
          $project: {
            tweet_children: 0
          }
        },
        {
          $skip: limit * (page - 1) //công thức phân trang
        },
        {
          $limit: limit
        }
      ])
      .toArray()

    const ids = tweetsComent.map((tweet) => tweet._id as ObjectId)
    const inc = user_id ? { user_views: 1 } : { guest_views: 1 }
    const [, total] = await Promise.all([
      databaseService.tweets.updateMany(
        {
          _id: {
            $in: ids //tìm những id nào có trong ids
          }
        },
        {
          $inc: inc, // tăng view
          $set: {
            updated_at: new Date()
          }
        }
      ),
      databaseService.tweets.countDocuments({
        parent_id: new ObjectId(tweet_id),
        type: tweet_type
      })
    ])

    //databaseService.tweets.updateMany thz này ko return về nên phải làm cánh forech hoặc dán lại code aggregate
    tweetsComent.forEach((item) => {
      item.updated_at = new Date()
      if (item.user_id) {
        item.user_views += 1
      } else {
        item.guest_views += 1
      }
    })

    return { tweetsComent, total }
  }

  async getTrendingRandomTweets(limit: number, page: number) {
    // lấy tweets từ 30 ngày trước
    const sevenDaysAgo = new Date()
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 30)

    return databaseService.tweets
      .aggregate([
        {
          $match: {
            audience: TweetAudience.Everyone,
            created_at: { $gte: sevenDaysAgo }
          }
        },
        // 1. Lấy Like
        {
          $lookup: {
            from: 'likes',
            localField: '_id',
            foreignField: 'tweet_id',
            as: 'likes'
          }
        },
        // 2. Lấy Bookmark
        {
          $lookup: {
            from: 'bookmarks',
            localField: '_id',
            foreignField: 'tweet_id',
            as: 'bookmarks'
          }
        },
        // 3. Lấy Comment (Reply)
        {
          $lookup: {
            from: 'tweets',
            localField: '_id',
            foreignField: 'parent_id',
            as: 'tweet_children'
          }
        },
        // 4. TÍNH ĐIỂM TRENDING (SCORE)
        {
          $addFields: {
            like_count: { $size: '$likes' },
            bookmark_count: { $size: '$bookmarks' },
            comment_count: {
              $size: {
                $filter: {
                  input: '$tweet_children',
                  as: 'child',
                  cond: { $eq: ['$$child.type', TweetType.Comment] }
                }
              }
            }
          }
        },
        {
          $addFields: {
            // Công thức: Like (3đ) + Bookmark (2đ) + Comment (2đ) + View (0.1đ)
            // Bạn có thể tự điều chỉnh hệ số này
            trending_score: {
              $add: [
                { $multiply: ['$like_count', 3] },
                { $multiply: ['$bookmark_count', 2] },
                { $multiply: ['$comment_count', 2] },
                { $multiply: ['$user_views', 0.1] }
              ]
            }
          }
        },
        // 5. Xóa dữ liệu rác trước khi Sort để MongoDB chạy nhanh hơn
        {
          $project: {
            likes: 0,
            bookmarks: 0,
            tweet_children: 0
          }
        },
        // 6. Sắp xếp theo Điểm Trending
        // Sửa lại thành ưu tiên created_at trước
        {
          $sort: { created_at: -1, trending_score: -1 }
        },
        // 7. Phân trang & Lấy tác giả
        {
          $skip: limit * (page - 1)
        },
        {
          $limit: limit
        },
        {
          $lookup: {
            from: 'users',
            localField: 'user_id',
            foreignField: '_id',
            as: 'authors'
          }
        },
        { $unwind: { path: '$authors' } },
        {
          $addFields: {
            author: {
              _id: '$authors._id',
              name: '$authors.name',
              username: '$authors.username',
              avatar: '$authors.avatar'
            }
          }
        },
        {
          $project: {
            authors: 0
          }
        }
      ])
      .toArray()
  }

  // async getnewFeeds({ user_id, page, limit }: { user_id: string; page: number; limit: number }) {
  //   const user_id_obj = new ObjectId(user_id)

  //   const followed_users = await databaseService.follower
  //     .find({ user_id: user_id_obj }, { projection: { followed_user_id: 1, _id: 0 } })
  //     .toArray()

  //   const handleTweetsViews = async (tweets: Document[]) => {
  //     if (tweets.length === 0) return
  //     const ids = tweets.map((tweet) => tweet._id as ObjectId)

  //     await databaseService.tweets.updateMany(
  //       { _id: { $in: ids } },
  //       { $inc: { user_views: 1 }, $set: { updated_at: new Date() } }
  //     )

  //     tweets.forEach((tweet) => {
  //       tweet.user_views += 1
  //       tweet.updated_at = new Date()
  //     })
  //   }

  //   // Các stage populate chung cho cả 2 nhánh (sau khi đã có field `user`)
  //   const enrichStages: Document[] = [
  //     { $lookup: { from: 'hashtags', localField: 'hashtags', foreignField: '_id', as: 'hashtags' } },
  //     { $lookup: { from: 'users', localField: 'mentions', foreignField: '_id', as: 'mentions' } },
  //     {
  //       $addFields: {
  //         mentions: {
  //           $map: {
  //             input: '$mentions',
  //             as: 'mention',
  //             in: {
  //               _id: '$$mention._id',
  //               name: '$$mention.name',
  //               username: '$$mention.username',
  //               email: '$$mention.email'
  //             }
  //           }
  //         }
  //       }
  //     },
  //     { $lookup: { from: 'bookmarks', localField: '_id', foreignField: 'tweet_id', as: 'bookmarks' } },
  //     { $lookup: { from: 'likes', localField: '_id', foreignField: 'tweet_id', as: 'likes' } },
  //     { $lookup: { from: 'tweets', localField: '_id', foreignField: 'parent_id', as: 'tweet_children' } },
  //     {
  //       $addFields: {
  //         bookmarks: { $size: '$bookmarks' },
  //         likes: { $size: '$likes' },
  //         retweetCount: {
  //           $size: {
  //             $filter: {
  //               input: '$tweet_children',
  //               as: 'children',
  //               cond: { $eq: ['$$children.type', TweetType.Retweet] }
  //             }
  //           }
  //         },
  //         CommentCount: {
  //           $size: {
  //             $filter: {
  //               input: '$tweet_children',
  //               as: 'children',
  //               cond: { $eq: ['$$children.type', TweetType.Comment] }
  //             }
  //           }
  //         },
  //         QuoteCount: {
  //           $size: {
  //             $filter: {
  //               input: '$tweet_children',
  //               as: 'children',
  //               cond: { $eq: ['$$children.type', TweetType.QuoteTweet] }
  //             }
  //           }
  //         }
  //       }
  //     },
  //     {
  //       $project: {
  //         tweet_children: 0,
  //         author: 0,
  //         'user.password': 0,
  //         'user.email': 0,
  //         'user.email_verify_token': 0,
  //         'user.forgot_password_token': 0,
  //         'user.date_of_birth': 0,
  //         'user.twitter_circle': 0
  //       }
  //     }
  //   ]

  //   // ==========================================
  //   // NHÁNH 1: NẾU CHƯA FOLLOW AI (TRENDING)
  //   // ==========================================
  //   if (followed_users.length === 0) {
  //     const trendingTweets = await this.getTrendingRandomTweets(limit, page)
  //     const tweetIds = trendingTweets.map((t) => t._id as ObjectId)

  //     // Giữ đúng thứ tự trendingTweets sau khi chạy aggregate enrich
  //     const enrichedTrending =
  //       tweetIds.length === 0
  //         ? []
  //         : await databaseService.tweets
  //             .aggregate([
  //               { $match: { _id: { $in: tweetIds } } },
  //               {
  //                 $lookup: {
  //                   from: 'users',
  //                   localField: 'user_id',
  //                   foreignField: '_id',
  //                   as: 'user'
  //                 }
  //               },
  //               { $unwind: { path: '$user' } },
  //               ...enrichStages
  //             ])
  //             .toArray()

  //     // Sắp xếp lại đúng thứ tự của trendingTweets ban đầu
  //     const orderMap = new Map(tweetIds.map((id, idx) => [id.toString(), idx]))
  //     enrichedTrending.sort((a, b) => (orderMap.get(a._id.toString()) ?? 0) - (orderMap.get(b._id.toString()) ?? 0))

  //     await handleTweetsViews(enrichedTrending)

  //     const thirtyDaysAgo = new Date()
  //     thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30)

  //     const total = await databaseService.tweets.countDocuments({
  //       audience: TweetAudience.Everyone,
  //       created_at: { $gte: thirtyDaysAgo }
  //     })

  //     return { tweets: enrichedTrending, total }
  //   }

  //   // ==========================================
  //   // NHÁNH 2: NẾU ĐÃ FOLLOW AI (FEED BÌNH THƯỜNG)
  //   // ==========================================
  //   const ids = followed_users.map((item) => item.followed_user_id)
  //   ids.push(user_id_obj)

  //   const matchStage = { user_id: { $in: ids } }
  //   const audienceStage = {
  //     $match: {
  //       $or: [
  //         { audience: TweetAudience.Everyone },
  //         {
  //           $and: [{ audience: TweetAudience.TwitterCircle }, { 'user.twitter_circle': { $in: [user_id_obj] } }]
  //         }
  //       ]
  //     }
  //   }

  //   const [tweets, totalResult] = await Promise.all([
  //     databaseService.tweets
  //       .aggregate([
  //         { $match: matchStage },
  //         {
  //           $lookup: {
  //             from: 'users',
  //             localField: 'user_id',
  //             foreignField: '_id',
  //             as: 'user'
  //           }
  //         },
  //         { $unwind: { path: '$user' } },
  //         audienceStage,
  //         { $sort: { created_at: -1 } },
  //         { $skip: limit * (page - 1) },
  //         { $limit: limit },
  //         ...enrichStages
  //       ])
  //       .toArray(),

  //     databaseService.tweets
  //       .aggregate([
  //         { $match: matchStage },
  //         { $lookup: { from: 'users', localField: 'user_id', foreignField: '_id', as: 'user' } },
  //         { $unwind: { path: '$user' } },
  //         audienceStage,
  //         { $count: 'total' }
  //       ])
  //       .toArray()
  //   ])

  //   await handleTweetsViews(tweets)

  //   return {
  //     tweets,
  //     total: totalResult[0]?.total || 0
  //   }
  // }

  // async getnewFeeds({ user_id, page, limit }: { user_id?: string; page: number; limit: number }) {
  //   const user_id_obj = user_id ? new ObjectId(user_id) : null

  //   // 1. Lấy danh sách follow nếu đã đăng nhập
  //   let ids: ObjectId[] = []
  //   if (user_id_obj) {
  //     const followed_users = await databaseService.follower
  //       .find({ user_id: user_id_obj }, { projection: { followed_user_id: 1, _id: 0 } })
  //       .toArray()

  //     ids = followed_users.map((item) => item.followed_user_id as ObjectId)
  //     ids.push(user_id_obj)
  //   }

  //   // 2. enrichStages GIỮ NGUYÊN như code gốc của bạn
  //   const enrichStages: Document[] = [
  //     { $lookup: { from: 'hashtags', localField: 'hashtags', foreignField: '_id', as: 'hashtags' } },
  //     { $lookup: { from: 'users', localField: 'mentions', foreignField: '_id', as: 'mentions' } },
  //     {
  //       $addFields: {
  //         mentions: {
  //           $map: {
  //             input: '$mentions',
  //             as: 'mention',
  //             in: {
  //               _id: '$$mention._id',
  //               name: '$$mention.name',
  //               username: '$$mention.username',
  //               email: '$$mention.email'
  //             }
  //           }
  //         }
  //       }
  //     },
  //     { $lookup: { from: 'bookmarks', localField: '_id', foreignField: 'tweet_id', as: 'bookmarks' } },
  //     { $lookup: { from: 'likes', localField: '_id', foreignField: 'tweet_id', as: 'likes' } },
  //     { $lookup: { from: 'tweets', localField: '_id', foreignField: 'parent_id', as: 'tweet_children' } },
  //     {
  //       $addFields: {
  //         bookmarks: { $size: '$bookmarks' },
  //         likes: { $size: '$likes' },
  //         retweetCount: {
  //           $size: {
  //             $filter: {
  //               input: '$tweet_children',
  //               as: 'children',
  //               cond: { $eq: ['$$children.type', TweetType.Retweet] }
  //             }
  //           }
  //         },
  //         CommentCount: {
  //           $size: {
  //             $filter: {
  //               input: '$tweet_children',
  //               as: 'children',
  //               cond: { $eq: ['$$children.type', TweetType.Comment] }
  //             }
  //           }
  //         },
  //         QuoteCount: {
  //           $size: {
  //             $filter: {
  //               input: '$tweet_children',
  //               as: 'children',
  //               cond: { $eq: ['$$children.type', TweetType.QuoteTweet] }
  //             }
  //           }
  //         }
  //       }
  //     },
  //     {
  //       $project: {
  //         tweet_children: 0,
  //         author: 0,
  //         'user.password': 0,
  //         'user.email': 0,
  //         'user.email_verify_token': 0,
  //         'user.forgot_password_token': 0,
  //         'user.date_of_birth': 0,
  //         'user.twitter_circle': 0
  //       }
  //     }
  //   ]

  //   // 3. Phân nhánh: khách vãng lai hoặc chưa follow ai -> feed công khai (mới nhất)
  //   const isPublicFeed = !user_id_obj || ids.length === 1

  //   const matchStage: Document = isPublicFeed ? { audience: TweetAudience.Everyone } : { user_id: { $in: ids } }

  //   const audienceStage: Document = isPublicFeed
  //     ? { $match: {} }
  //     : {
  //         $match: {
  //           $or: [
  //             { audience: TweetAudience.Everyone },
  //             {
  //               $and: [{ audience: TweetAudience.TwitterCircle }, { 'user.twitter_circle': { $in: [user_id_obj] } }]
  //             }
  //           ]
  //         }
  //       }

  //   // 4. Query song song: lấy tweets + đếm total
  //   const [tweets, totalResult] = await Promise.all([
  //     databaseService.tweets
  //       .aggregate([
  //         { $match: matchStage },
  //         {
  //           $lookup: {
  //             from: 'users',
  //             localField: 'user_id',
  //             foreignField: '_id',
  //             as: 'user'
  //           }
  //         },
  //         { $unwind: { path: '$user' } },
  //         audienceStage,
  //         { $sort: { created_at: -1 } },
  //         { $skip: limit * (page - 1) },
  //         { $limit: limit },
  //         ...enrichStages
  //       ])
  //       .toArray(),

  //     databaseService.tweets
  //       .aggregate([
  //         { $match: matchStage },
  //         { $lookup: { from: 'users', localField: 'user_id', foreignField: '_id', as: 'user' } },
  //         { $unwind: { path: '$user' } },
  //         audienceStage,
  //         { $count: 'total' }
  //       ])
  //       .toArray()
  //   ])

  //   return {
  //     tweets,
  //     total: totalResult[0]?.total || 0
  //   }
  // }

  async getnewFeeds({ user_id, page, limit }: { user_id?: string; page: number; limit: number }) {
    const user_id_obj = user_id ? new ObjectId(user_id) : null

    // 1. Lấy danh sách follow nếu đã đăng nhập
    let ids: ObjectId[] = []
    if (user_id_obj) {
      const followed_users = await databaseService.follower
        .find({ user_id: user_id_obj }, { projection: { followed_user_id: 1, _id: 0 } })
        .toArray()

      ids = followed_users.map((item) => item.followed_user_id as ObjectId)
      ids.push(user_id_obj)
    }

    // 2. enrichStages
    const enrichStages: Document[] = [
      { $lookup: { from: 'hashtags', localField: 'hashtags', foreignField: '_id', as: 'hashtags' } },
      { $lookup: { from: 'users', localField: 'mentions', foreignField: '_id', as: 'mentions' } },
      {
        $addFields: {
          mentions: {
            $map: {
              input: '$mentions',
              as: 'mention',
              in: {
                _id: '$$mention._id',
                name: '$$mention.name',
                username: '$$mention.username',
                email: '$$mention.email'
              }
            }
          }
        }
      },

      // Lookup likes / bookmarks / children cho chính tweet hiện tại
      { $lookup: { from: 'bookmarks', localField: '_id', foreignField: 'tweet_id', as: 'bookmarks' } },
      { $lookup: { from: 'likes', localField: '_id', foreignField: 'tweet_id', as: 'likes' } },
      { $lookup: { from: 'tweets', localField: '_id', foreignField: 'parent_id', as: 'tweet_children' } },

      // 👇 Lookup bài gốc (nếu là Retweet / QuoteTweet)
      { $lookup: { from: 'tweets', localField: 'parent_id', foreignField: '_id', as: 'parent_tweet' } },
      { $unwind: { path: '$parent_tweet', preserveNullAndEmptyArrays: true } },
      {
        $lookup: {
          from: 'users',
          localField: 'parent_tweet.user_id',
          foreignField: '_id',
          as: 'parent_tweet.user'
        }
      },
      { $unwind: { path: '$parent_tweet.user', preserveNullAndEmptyArrays: true } },
      {
        $lookup: {
          from: 'hashtags',
          localField: 'parent_tweet.hashtags',
          foreignField: '_id',
          as: 'parent_tweet.hashtags'
        }
      },

      // 👇 Lookup likes / bookmarks / children cho bài gốc để tính trạng thái tương tác
      {
        $lookup: {
          from: 'likes',
          localField: 'parent_tweet._id',
          foreignField: 'tweet_id',
          as: 'parent_likes'
        }
      },
      {
        $lookup: {
          from: 'bookmarks',
          localField: 'parent_tweet._id',
          foreignField: 'tweet_id',
          as: 'parent_bookmarks'
        }
      },
      {
        $lookup: {
          from: 'tweets',
          localField: 'parent_tweet._id',
          foreignField: 'parent_id',
          as: 'parent_children'
        }
      },

      // Tính toán cho tweet hiện tại
      {
        $addFields: {
          is_liked: user_id_obj ? { $in: [user_id_obj, '$likes.user_id'] } : false,
          is_bookmarked: user_id_obj ? { $in: [user_id_obj, '$bookmarks.user_id'] } : false,
          is_retweeted: user_id_obj
            ? {
                $anyElementTrue: {
                  $map: {
                    input: '$tweet_children',
                    as: 'child',
                    in: {
                      $and: [{ $eq: ['$$child.user_id', user_id_obj] }, { $eq: ['$$child.type', TweetType.Retweet] }]
                    }
                  }
                }
              }
            : false,
          bookmarks: { $size: '$bookmarks' },
          likes: { $size: '$likes' },
          retweetCount: {
            $size: {
              $filter: {
                input: '$tweet_children',
                as: 'children',
                cond: { $eq: ['$$children.type', TweetType.Retweet] }
              }
            }
          },
          CommentCount: {
            $size: {
              $filter: {
                input: '$tweet_children',
                as: 'children',
                cond: { $eq: ['$$children.type', TweetType.Comment] }
              }
            }
          },
          QuoteCount: {
            $size: {
              $filter: {
                input: '$tweet_children',
                as: 'children',
                cond: { $eq: ['$$children.type', TweetType.QuoteTweet] }
              }
            }
          }
        }
      },

      // Tính toán cho parent_tweet (nếu có)
      {
        $addFields: {
          'parent_tweet.likes': { $size: '$parent_likes' },
          'parent_tweet.is_liked': user_id_obj ? { $in: [user_id_obj, '$parent_likes.user_id'] } : false,
          'parent_tweet.bookmarks': { $size: '$parent_bookmarks' },
          'parent_tweet.is_bookmarked': user_id_obj ? { $in: [user_id_obj, '$parent_bookmarks.user_id'] } : false,
          'parent_tweet.retweetCount': {
            $size: {
              $filter: {
                input: '$parent_children',
                as: 'c',
                cond: { $eq: ['$$c.type', TweetType.Retweet] }
              }
            }
          },
          'parent_tweet.CommentCount': {
            $size: {
              $filter: {
                input: '$parent_children',
                as: 'c',
                cond: { $eq: ['$$c.type', TweetType.Comment] }
              }
            }
          },
          'parent_tweet.QuoteCount': {
            $size: {
              $filter: {
                input: '$parent_children',
                as: 'c',
                cond: { $eq: ['$$c.type', TweetType.QuoteTweet] }
              }
            }
          },
          'parent_tweet.is_retweeted': user_id_obj
            ? {
                $anyElementTrue: {
                  $map: {
                    input: '$parent_children',
                    as: 'c',
                    in: {
                      $and: [{ $eq: ['$$c.user_id', user_id_obj] }, { $eq: ['$$c.type', TweetType.Retweet] }]
                    }
                  }
                }
              }
            : false
        }
      },

      {
        $project: {
          tweet_children: 0,
          author: 0,
          parent_likes: 0,
          parent_bookmarks: 0,
          parent_children: 0,
          'user.password': 0,
          'user.email': 0,
          'user.email_verify_token': 0,
          'user.forgot_password_token': 0,
          'user.date_of_birth': 0,
          'user.twitter_circle': 0,
          'parent_tweet.user.password': 0,
          'parent_tweet.user.email': 0,
          'parent_tweet.user.email_verify_token': 0,
          'parent_tweet.user.forgot_password_token': 0,
          'parent_tweet.user.date_of_birth': 0,
          'parent_tweet.user.twitter_circle': 0
        }
      }
    ]

    // 3. Phân nhánh feed
    const isPublicFeed = !user_id_obj || ids.length === 1

    const matchStage: Document = isPublicFeed ? { audience: TweetAudience.Everyone } : { user_id: { $in: ids } }

    const audienceStage: Document = isPublicFeed
      ? { $match: {} }
      : {
          $match: {
            $or: [
              { audience: TweetAudience.Everyone },
              {
                $and: [{ audience: TweetAudience.TwitterCircle }, { 'user.twitter_circle': { $in: [user_id_obj] } }]
              }
            ]
          }
        }

    // 4. Query song song
    const [tweets, totalResult] = await Promise.all([
      databaseService.tweets
        .aggregate([
          { $match: matchStage },
          {
            $lookup: {
              from: 'users',
              localField: 'user_id',
              foreignField: '_id',
              as: 'user'
            }
          },
          { $unwind: { path: '$user' } },
          audienceStage,
          { $sort: { created_at: -1 } },
          { $skip: limit * (page - 1) },
          { $limit: limit },
          ...enrichStages
        ])
        .toArray(),

      databaseService.tweets
        .aggregate([
          { $match: matchStage },
          { $lookup: { from: 'users', localField: 'user_id', foreignField: '_id', as: 'user' } },
          { $unwind: { path: '$user' } },
          audienceStage,
          { $count: 'total' }
        ])
        .toArray()
    ])

    return {
      tweets,
      total: totalResult[0]?.total || 0
    }
  }

  async reTweetService({
    parent_id,
    type,
    content,
    user_id,
    hashtags = [],
    mentions = [],
    medias = []
  }: {
    parent_id: string
    type: TweetType
    content?: string
    user_id: string
    hashtags?: string[]
    mentions?: string[]
    medias?: Media[]
  }) {
    const objUser_id = new ObjectId(user_id)
    const objParentId = new ObjectId(parent_id)

    const existingRetweet = await databaseService.tweets.findOne({
      user_id: objUser_id,
      parent_id: objParentId,
      type: TweetType.Retweet
    })
    if (existingRetweet) {
      throw new ErrorWithStatus({ message: 'Bạn đã retweet bài viết này rồi', status: 400 })
    }

    const parentTweet = await databaseService.tweets.findOne({ _id: objParentId })
    if (!parentTweet) {
      throw new ErrorWithStatus({
        message: 'Bài viết gốc không tồn tại',
        status: 404
      })
    }

    const isQuote = type === TweetType.QuoteTweet
    const notiType = isQuote ? NotificationType.QUOTE_TWEET : NotificationType.RETWEET

    await databaseService.tweets.insertOne(
      new Tweet({
        user_id: objUser_id,
        type: isQuote ? TweetType.QuoteTweet : TweetType.Retweet,
        audience: parentTweet.audience,
        content: isQuote ? content || '' : '',
        hashtags: isQuote ? hashtags.map((id) => new ObjectId(id)) : [],
        medias: isQuote ? medias : [],
        mentions: isQuote ? mentions : [],
        parent_id: objParentId.toString() // ← dùng objParentId, tránh convert lại
      })
    )

    if (parentTweet.user_id.toString() !== user_id) {
      await databaseService.notification.insertOne(
        new Notification({
          sender_id: objUser_id,
          receiver_id: parentTweet.user_id,
          type: notiType,
          tweet_id: objParentId
        })
      )
    }

    return {
      message: isQuote ? 'Đã trích dẫn bài viết' : 'Đã Retweet'
    }
  }

  async unRetweetService({ parent_id, user_id }: { parent_id: string; user_id: string }) {
    const objUser_id = new ObjectId(user_id)
    const objParentId = new ObjectId(parent_id)

    // Xóa bài retweet (chỉ xóa đúng bản ghi của user đó với type Retweet/Quote)
    const result = await databaseService.tweets.findOneAndDelete({
      user_id: objUser_id,
      parent_id: objParentId,
      type: { $in: [TweetType.Retweet, TweetType.QuoteTweet] }
    })

    if (!result) {
      throw new ErrorWithStatus({
        message: 'Bạn chưa retweet bài viết này',
        status: 404
      })
    }

    // Xóa thông báo đã tạo trước đó (tránh rác DB)
    await databaseService.notification.deleteOne({
      sender_id: objUser_id,
      tweet_id: objParentId,
      type: { $in: [NotificationType.RETWEET, NotificationType.QUOTE_TWEET] }
    })

    return {
      message: 'Đã hủy Retweet'
    }
  }

  // async getListHistoryPost({ user_id, page, limit }: { user_id: string; page: number; limit: number }) {
  //   const user_Id = new ObjectId(user_id)
  //   const skip = limit * (page - 1)

  //   const [total, tweets] = await Promise.all([
  //     // Đếm tổng số bài viết gốc của user
  //     databaseService.tweets.countDocuments({ user_id: user_Id }),

  //     // Lấy danh sách bài viết có phân trang
  //     databaseService.tweets
  //       .aggregate([
  //         {
  //           $match: {
  //             user_id: user_Id
  //           }
  //         },
  //         {
  //           $lookup: {
  //             from: 'users',
  //             localField: 'user_id',
  //             foreignField: '_id',
  //             as: 'user'
  //           }
  //         },
  //         {
  //           $unwind: {
  //             path: '$user'
  //           }
  //         },
  //         {
  //           $lookup: {
  //             from: 'hashtags',
  //             localField: 'hashtags',
  //             foreignField: '_id',
  //             as: 'hashtags'
  //           }
  //         },
  //         // BỎ $unwind hashtags để không nhân bản bài viết
  //         {
  //           $lookup: {
  //             from: 'users',
  //             localField: 'mentions',
  //             foreignField: '_id',
  //             as: 'mentions'
  //           }
  //         },
  //         {
  //           $addFields: {
  //             mentions: {
  //               $map: {
  //                 input: '$mentions',
  //                 as: 'mention',
  //                 in: {
  //                   _id: '$$mention._id',
  //                   name: '$$mention.name',
  //                   username: '$$mention.username',
  //                   email: '$$mention.email'
  //                 }
  //               }
  //             }
  //           }
  //         },
  //         {
  //           $lookup: {
  //             from: 'bookmarks',
  //             localField: '_id',
  //             foreignField: 'tweet_id',
  //             as: 'bookmarks'
  //           }
  //         },
  //         {
  //           $lookup: {
  //             from: 'likes',
  //             localField: '_id',
  //             foreignField: 'tweet_id',
  //             as: 'likes'
  //           }
  //         },
  //         {
  //           $lookup: {
  //             from: 'tweets',
  //             localField: '_id',
  //             foreignField: 'parent_id',
  //             as: 'tweet_children'
  //           }
  //         },
  //         {
  //           $addFields: {
  //             bookmarks: { $size: '$bookmarks' },
  //             likes: { $size: '$likes' },
  //             retweetCount: {
  //               $size: {
  //                 $filter: {
  //                   input: '$tweet_children',
  //                   as: 'tweet',
  //                   cond: { $eq: ['$$tweet.type', 1] }
  //                 }
  //               }
  //             },
  //             CommentCount: {
  //               $size: {
  //                 $filter: {
  //                   input: '$tweet_children',
  //                   as: 'tweet',
  //                   cond: { $eq: ['$$tweet.type', 2] }
  //                 }
  //               }
  //             },
  //             QuoteCount: {
  //               $size: {
  //                 $filter: {
  //                   input: '$tweet_children',
  //                   as: 'tweet',
  //                   cond: { $eq: ['$$tweet.type', 3] }
  //                 }
  //               }
  //             },
  //             tweet_children: { $size: '$tweet_children' }
  //           }
  //         },
  //         {
  //           $project: {
  //             user: {
  //               cover_photo: 0,
  //               password: 0,
  //               created_at: 0,
  //               updated_at: 0,
  //               verify: 0,
  //               forgot_password_token: 0,
  //               twitter_circle: 0,
  //               email_verify_token: 0
  //             },
  //             tweet_children: 0
  //           }
  //         },
  //         { $sort: { created_at: -1 } },
  //         { $skip: skip },
  //         { $limit: limit }
  //       ])
  //       .toArray()
  //   ])

  //   return {
  //     message: 'Success List History Post',
  //     tweets,
  //     total
  //   }
  // }

  // async getnewFeeds({ user_id, page, limit }: { user_id?: string; page: number; limit: number }) {
  //   const user_id_obj = user_id ? new ObjectId(user_id) : null

  //   // 1. Lấy danh sách follow nếu đã đăng nhập
  //   let ids: ObjectId[] = []
  //   if (user_id_obj) {
  //     const followed_users = await databaseService.follower
  //       .find({ user_id: user_id_obj }, { projection: { followed_user_id: 1, _id: 0 } })
  //       .toArray()

  //     ids = followed_users.map((item) => item.followed_user_id as ObjectId)
  //     ids.push(user_id_obj)
  //   }

  //   // 2. enrichStages
  //   const enrichStages: Document[] = [
  //     { $lookup: { from: 'hashtags', localField: 'hashtags', foreignField: '_id', as: 'hashtags' } },
  //     { $lookup: { from: 'users', localField: 'mentions', foreignField: '_id', as: 'mentions' } },
  //     {
  //       $addFields: {
  //         mentions: {
  //           $map: {
  //             input: '$mentions',
  //             as: 'mention',
  //             in: {
  //               _id: '$$mention._id',
  //               name: '$$mention.name',
  //               username: '$$mention.username',
  //               email: '$$mention.email'
  //             }
  //           }
  //         }
  //       }
  //     },
  //     { $lookup: { from: 'bookmarks', localField: '_id', foreignField: 'tweet_id', as: 'bookmarks' } },
  //     { $lookup: { from: 'likes', localField: '_id', foreignField: 'tweet_id', as: 'likes' } },
  //     { $lookup: { from: 'tweets', localField: '_id', foreignField: 'parent_id', as: 'tweet_children' } },
  //     {
  //       $addFields: {
  //         // 👇 Tính trạng thái của user hiện tại TRƯỚC khi biến mảng thành số
  //         is_liked: user_id_obj ? { $in: [user_id_obj, '$likes.user_id'] } : false,
  //         is_bookmarked: user_id_obj ? { $in: [user_id_obj, '$bookmarks.user_id'] } : false,
  //         is_retweeted: user_id_obj
  //           ? {
  //               $anyElementTrue: {
  //                 $map: {
  //                   input: '$tweet_children',
  //                   as: 'child',
  //                   in: {
  //                     $and: [{ $eq: ['$$child.user_id', user_id_obj] }, { $eq: ['$$child.type', TweetType.Retweet] }]
  //                   }
  //                 }
  //               }
  //             }
  //           : false,

  //         bookmarks: { $size: '$bookmarks' },
  //         likes: { $size: '$likes' },
  //         retweetCount: {
  //           $size: {
  //             $filter: {
  //               input: '$tweet_children',
  //               as: 'children',
  //               cond: { $eq: ['$$children.type', TweetType.Retweet] }
  //             }
  //           }
  //         },
  //         CommentCount: {
  //           $size: {
  //             $filter: {
  //               input: '$tweet_children',
  //               as: 'children',
  //               cond: { $eq: ['$$children.type', TweetType.Comment] }
  //             }
  //           }
  //         },
  //         QuoteCount: {
  //           $size: {
  //             $filter: {
  //               input: '$tweet_children',
  //               as: 'children',
  //               cond: { $eq: ['$$children.type', TweetType.QuoteTweet] }
  //             }
  //           }
  //         }
  //       }
  //     },
  //     {
  //       $project: {
  //         tweet_children: 0,
  //         author: 0,
  //         'user.password': 0,
  //         'user.email': 0,
  //         'user.email_verify_token': 0,
  //         'user.forgot_password_token': 0,
  //         'user.date_of_birth': 0,
  //         'user.twitter_circle': 0
  //       }
  //     }
  //   ]

  //   // 3. Phân nhánh feed
  //   const isPublicFeed = !user_id_obj || ids.length === 1

  //   const matchStage: Document = isPublicFeed ? { audience: TweetAudience.Everyone } : { user_id: { $in: ids } }

  //   const audienceStage: Document = isPublicFeed
  //     ? { $match: {} }
  //     : {
  //         $match: {
  //           $or: [
  //             { audience: TweetAudience.Everyone },
  //             {
  //               $and: [{ audience: TweetAudience.TwitterCircle }, { 'user.twitter_circle': { $in: [user_id_obj] } }]
  //             }
  //           ]
  //         }
  //       }

  //   // 4. Query song song
  //   const [tweets, totalResult] = await Promise.all([
  //     databaseService.tweets
  //       .aggregate([
  //         { $match: matchStage },
  //         {
  //           $lookup: {
  //             from: 'users',
  //             localField: 'user_id',
  //             foreignField: '_id',
  //             as: 'user'
  //           }
  //         },
  //         { $unwind: { path: '$user' } },
  //         audienceStage,
  //         { $sort: { created_at: -1 } },
  //         { $skip: limit * (page - 1) },
  //         { $limit: limit },
  //         ...enrichStages
  //       ])
  //       .toArray(),

  //     databaseService.tweets
  //       .aggregate([
  //         { $match: matchStage },
  //         { $lookup: { from: 'users', localField: 'user_id', foreignField: '_id', as: 'user' } },
  //         { $unwind: { path: '$user' } },
  //         audienceStage,
  //         { $count: 'total' }
  //       ])
  //       .toArray()
  //   ])

  //   return {
  //     tweets,
  //     total: totalResult[0]?.total || 0
  //   }
  // }

  // async getListHistoryPost({ user_id, page, limit }: { user_id: string; page: number; limit: number }) {
  //   const user_Id = new ObjectId(user_id)
  //   const skip = limit * (page - 1)

  //   const [total, tweets] = await Promise.all([
  //     databaseService.tweets.countDocuments({ user_id: user_Id }),

  //     databaseService.tweets
  //       .aggregate([
  //         { $match: { user_id: user_Id } },
  //         {
  //           $lookup: {
  //             from: 'users',
  //             localField: 'user_id',
  //             foreignField: '_id',
  //             as: 'user'
  //           }
  //         },
  //         { $unwind: { path: '$user' } },
  //         {
  //           $lookup: {
  //             from: 'hashtags',
  //             localField: 'hashtags',
  //             foreignField: '_id',
  //             as: 'hashtags'
  //           }
  //         },
  //         {
  //           $lookup: {
  //             from: 'users',
  //             localField: 'mentions',
  //             foreignField: '_id',
  //             as: 'mentions'
  //           }
  //         },
  //         {
  //           $addFields: {
  //             mentions: {
  //               $map: {
  //                 input: '$mentions',
  //                 as: 'mention',
  //                 in: {
  //                   _id: '$$mention._id',
  //                   name: '$$mention.name',
  //                   username: '$$mention.username',
  //                   email: '$$mention.email'
  //                 }
  //               }
  //             }
  //           }
  //         },
  //         {
  //           $lookup: {
  //             from: 'bookmarks',
  //             localField: '_id',
  //             foreignField: 'tweet_id',
  //             as: 'bookmarks'
  //           }
  //         },
  //         {
  //           $lookup: {
  //             from: 'likes',
  //             localField: '_id',
  //             foreignField: 'tweet_id',
  //             as: 'likes'
  //           }
  //         },
  //         {
  //           $lookup: {
  //             from: 'tweets',
  //             localField: '_id',
  //             foreignField: 'parent_id',
  //             as: 'tweet_children'
  //           }
  //         },
  //         {
  //           $addFields: {
  //             // 👇 Tính trạng thái user hiện tại TRƯỚC khi biến mảng thành số
  //             is_liked: { $in: [user_Id, '$likes.user_id'] },
  //             is_bookmarked: { $in: [user_Id, '$bookmarks.user_id'] },
  //             is_retweeted: {
  //               $anyElementTrue: {
  //                 $map: {
  //                   input: '$tweet_children',
  //                   as: 'child',
  //                   in: {
  //                     $and: [{ $eq: ['$$child.user_id', user_Id] }, { $eq: ['$$child.type', 1] }]
  //                   }
  //                 }
  //               }
  //             },

  //             bookmarks: { $size: '$bookmarks' },
  //             likes: { $size: '$likes' },
  //             retweetCount: {
  //               $size: {
  //                 $filter: {
  //                   input: '$tweet_children',
  //                   as: 'tweet',
  //                   cond: { $eq: ['$$tweet.type', 1] }
  //                 }
  //               }
  //             },
  //             CommentCount: {
  //               $size: {
  //                 $filter: {
  //                   input: '$tweet_children',
  //                   as: 'tweet',
  //                   cond: { $eq: ['$$tweet.type', 2] }
  //                 }
  //               }
  //             },
  //             QuoteCount: {
  //               $size: {
  //                 $filter: {
  //                   input: '$tweet_children',
  //                   as: 'tweet',
  //                   cond: { $eq: ['$$tweet.type', 3] }
  //                 }
  //               }
  //             },
  //             tweet_children: { $size: '$tweet_children' }
  //           }
  //         },
  //         {
  //           $project: {
  //             user: {
  //               cover_photo: 0,
  //               password: 0,
  //               created_at: 0,
  //               updated_at: 0,
  //               verify: 0,
  //               forgot_password_token: 0,
  //               twitter_circle: 0,
  //               email_verify_token: 0
  //             },
  //             tweet_children: 0
  //           }
  //         },
  //         { $sort: { created_at: -1 } },
  //         { $skip: skip },
  //         { $limit: limit }
  //       ])
  //       .toArray()
  //   ])

  //   return {
  //     message: 'Success List History Post',
  //     tweets,
  //     total
  //   }
  // }

  async getListHistoryPost({ user_id, page, limit }: { user_id: string; page: number; limit: number }) {
    const user_Id = new ObjectId(user_id)
    const skip = limit * (page - 1)

    const [total, tweets] = await Promise.all([
      databaseService.tweets.countDocuments({ user_id: user_Id }),

      databaseService.tweets
        .aggregate([
          { $match: { user_id: user_Id } },
          {
            $lookup: {
              from: 'users',
              localField: 'user_id',
              foreignField: '_id',
              as: 'user'
            }
          },
          { $unwind: { path: '$user' } },
          {
            $lookup: {
              from: 'hashtags',
              localField: 'hashtags',
              foreignField: '_id',
              as: 'hashtags'
            }
          },
          {
            $lookup: {
              from: 'users',
              localField: 'mentions',
              foreignField: '_id',
              as: 'mentions'
            }
          },
          {
            $addFields: {
              mentions: {
                $map: {
                  input: '$mentions',
                  as: 'mention',
                  in: {
                    _id: '$$mention._id',
                    name: '$$mention.name',
                    username: '$$mention.username',
                    email: '$$mention.email'
                  }
                }
              }
            }
          },
          { $lookup: { from: 'bookmarks', localField: '_id', foreignField: 'tweet_id', as: 'bookmarks' } },
          { $lookup: { from: 'likes', localField: '_id', foreignField: 'tweet_id', as: 'likes' } },
          { $lookup: { from: 'tweets', localField: '_id', foreignField: 'parent_id', as: 'tweet_children' } },

          // 👇 Lookup bài gốc
          { $lookup: { from: 'tweets', localField: 'parent_id', foreignField: '_id', as: 'parent_tweet' } },
          { $unwind: { path: '$parent_tweet', preserveNullAndEmptyArrays: true } },
          {
            $lookup: {
              from: 'users',
              localField: 'parent_tweet.user_id',
              foreignField: '_id',
              as: 'parent_tweet.user'
            }
          },
          { $unwind: { path: '$parent_tweet.user', preserveNullAndEmptyArrays: true } },
          {
            $lookup: {
              from: 'hashtags',
              localField: 'parent_tweet.hashtags',
              foreignField: '_id',
              as: 'parent_tweet.hashtags'
            }
          },

          // 👇 Lookup likes / bookmarks / children cho bài gốc
          {
            $lookup: {
              from: 'likes',
              localField: 'parent_tweet._id',
              foreignField: 'tweet_id',
              as: 'parent_likes'
            }
          },
          {
            $lookup: {
              from: 'bookmarks',
              localField: 'parent_tweet._id',
              foreignField: 'tweet_id',
              as: 'parent_bookmarks'
            }
          },
          {
            $lookup: {
              from: 'tweets',
              localField: 'parent_tweet._id',
              foreignField: 'parent_id',
              as: 'parent_children'
            }
          },

          // Tính toán cho tweet hiện tại
          {
            $addFields: {
              is_liked: { $in: [user_Id, '$likes.user_id'] },
              is_bookmarked: { $in: [user_Id, '$bookmarks.user_id'] },
              is_retweeted: {
                $anyElementTrue: {
                  $map: {
                    input: '$tweet_children',
                    as: 'child',
                    in: {
                      $and: [{ $eq: ['$$child.user_id', user_Id] }, { $eq: ['$$child.type', 1] }]
                    }
                  }
                }
              },
              bookmarks: { $size: '$bookmarks' },
              likes: { $size: '$likes' },
              retweetCount: {
                $size: {
                  $filter: {
                    input: '$tweet_children',
                    as: 'tweet',
                    cond: { $eq: ['$$tweet.type', 1] }
                  }
                }
              },
              CommentCount: {
                $size: {
                  $filter: {
                    input: '$tweet_children',
                    as: 'tweet',
                    cond: { $eq: ['$$tweet.type', 2] }
                  }
                }
              },
              QuoteCount: {
                $size: {
                  $filter: {
                    input: '$tweet_children',
                    as: 'tweet',
                    cond: { $eq: ['$$tweet.type', 3] }
                  }
                }
              },
              tweet_children: { $size: '$tweet_children' }
            }
          },

          // Tính toán cho parent_tweet
          {
            $addFields: {
              'parent_tweet.likes': { $size: '$parent_likes' },
              'parent_tweet.is_liked': { $in: [user_Id, '$parent_likes.user_id'] },
              'parent_tweet.bookmarks': { $size: '$parent_bookmarks' },
              'parent_tweet.is_bookmarked': { $in: [user_Id, '$parent_bookmarks.user_id'] },
              'parent_tweet.retweetCount': {
                $size: {
                  $filter: {
                    input: '$parent_children',
                    as: 'c',
                    cond: { $eq: ['$$c.type', 1] }
                  }
                }
              },
              'parent_tweet.CommentCount': {
                $size: {
                  $filter: {
                    input: '$parent_children',
                    as: 'c',
                    cond: { $eq: ['$$c.type', 2] }
                  }
                }
              },
              'parent_tweet.QuoteCount': {
                $size: {
                  $filter: {
                    input: '$parent_children',
                    as: 'c',
                    cond: { $eq: ['$$c.type', 3] }
                  }
                }
              },
              'parent_tweet.is_retweeted': {
                $anyElementTrue: {
                  $map: {
                    input: '$parent_children',
                    as: 'c',
                    in: {
                      $and: [{ $eq: ['$$c.user_id', user_Id] }, { $eq: ['$$c.type', 1] }]
                    }
                  }
                }
              }
            }
          },

          {
            $project: {
              user: {
                cover_photo: 0,
                password: 0,
                created_at: 0,
                updated_at: 0,
                verify: 0,
                forgot_password_token: 0,
                twitter_circle: 0,
                email_verify_token: 0
              },
              'parent_tweet.user.password': 0,
              'parent_tweet.user.email': 0,
              'parent_tweet.user.email_verify_token': 0,
              'parent_tweet.user.forgot_password_token': 0,
              'parent_tweet.user.twitter_circle': 0,
              parent_likes: 0,
              parent_bookmarks: 0,
              parent_children: 0,
              tweet_children: 0
            }
          },
          { $sort: { created_at: -1 } },
          { $skip: skip },
          { $limit: limit }
        ])
        .toArray()
    ])

    return {
      message: 'Success List History Post',
      tweets,
      total
    }
  }
}

const tweetsServices = new TweetsService()
export default tweetsServices
